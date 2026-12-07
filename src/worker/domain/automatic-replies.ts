import { and, eq, gt, isNull } from "drizzle-orm";
import { replyGoesByEmail } from "../../shared/signature";
import type { Id, TicketSummary } from "../../shared/types";
import { AI_AUTHOR_ID } from "../ai/author";
import type { Db } from "../db/client";
import { automationRules, customers, emailMessages, messages, tickets } from "../db/schema";
import { isoTime } from "../lib/time";
import { AUTOMATION_AUTHOR_ID } from "./automation-engine";

/**
 * "yes", or why not: a no-reply or bounce address, the ticket's daily limit, or a contact
 * form or chat address that didn't pass Turnstile and hasn't written in by email.
 */
export type AutomaticReplyVerdict = "yes" | "unreadAddress" | "dailyLimit" | "unverifiedAddress";

/**
 * The one rule for replies the workspace sends by itself: the out-of-hours reply, a
 * rule's saved reply and the AI teammate's first answer. An agent's own reply never
 * asks.
 *
 * Anyone can type any address into the contact form or the widget, so a ticket from
 * there only gets an automatic email when the form or chat passed Turnstile (a person,
 * not a script, sent it; it doesn't prove the address is theirs) or the address has
 * written in by email before. Otherwise a script could make the helpdesk email strangers.
 *
 * No automatic reply goes to a no-reply or bounce address, where it would go nowhere or
 * start a loop. And a ticket gets at most MAX_AUTOMATIC_REPLIES_PER_DAY in any 24 hours, so
 * two auto-responders answering each other send at most that many before a person steps in.
 */
export async function mayReplyAutomatically(db: Db, workspaceId: Id, ticket: TicketSummary, now: Date): Promise<AutomaticReplyVerdict> {
  // A reply in a chat that is still going appears in the chat, not in an inbox.
  if (!replyGoesByEmail(ticket.chat)) {
    return "yes";
  }
  if (isUnreadAddress(await customerEmailOf(db, workspaceId, ticket.customerId))) {
    return "unreadAddress";
  }
  if (await hasReachedDailyLimit(db, workspaceId, ticket.id, now)) {
    return "dailyLimit";
  }
  if (ticket.channel === "email") {
    return "yes";
  }
  if (await passedTurnstile(db, workspaceId, ticket.id)) {
    return "yes";
  }
  if (await hasWrittenInByEmail(db, workspaceId, ticket.customerId)) {
    return "yes";
  }
  return "unverifiedAddress";
}

/** "noreply" and its spellings anywhere in the address's local part, as in forwarding-noreply@google.com. */
const NO_REPLY_ANYWHERE = /noreply|no-reply|donotreply|do-not-reply/;

/** Bounce and mail-system addresses, which start with these words. */
const MAIL_SYSTEM_AT_START = /^(mailer-daemon|postmaster|bounces?)([+._-]|$)/;

/** No-reply and bounce addresses: nobody reads what is sent to them. */
function isUnreadAddress(address: string): boolean {
  const localPart = address.split("@")[0].toLowerCase();
  if (NO_REPLY_ANYWHERE.test(localPart)) {
    return true;
  }
  return MAIL_SYSTEM_AT_START.test(localPart);
}

async function customerEmailOf(db: Db, workspaceId: Id, customerId: Id): Promise<string> {
  const customer = await db.query.customers.findFirst({
    columns: { email: true },
    where: and(eq(customers.workspaceId, workspaceId), eq(customers.id, customerId)),
  });
  return customer?.email ?? "";
}

async function passedTurnstile(db: Db, workspaceId: Id, ticketId: Id): Promise<boolean> {
  const row = await db.query.tickets.findFirst({
    columns: { turnstilePassed: true },
    where: and(eq(tickets.workspaceId, workspaceId), eq(tickets.id, ticketId)),
  });
  return row?.turnstilePassed === true;
}

/** An email that arrived from the customer's own address (not someone else on a thread), on any of their tickets. */
async function hasWrittenInByEmail(db: Db, workspaceId: Id, customerId: Id): Promise<boolean> {
  const found = await db
    .select({ id: emailMessages.id })
    .from(emailMessages)
    .innerJoin(messages, eq(messages.id, emailMessages.messageId))
    .where(
      and(
        eq(emailMessages.workspaceId, workspaceId),
        eq(emailMessages.direction, "inbound"),
        eq(messages.authorId, customerId),
        isNull(messages.senderEmail),
      ),
    )
    .limit(1);
  return found.length > 0;
}

/** "automation", the AI teammate, or the id of one of the workspace's automation rules. */
export async function isAutomationAuthor(db: Db, workspaceId: Id, authorId: string): Promise<boolean> {
  if (authorId === AUTOMATION_AUTHOR_ID || authorId === AI_AUTHOR_ID) {
    return true;
  }
  const rule = await db.query.automationRules.findFirst({ where: and(eq(automationRules.workspaceId, workspaceId), eq(automationRules.id, authorId)) });
  return rule !== undefined;
}

const DAY_MS = 24 * 60 * 60_000;

/**
 * The away reply and the AI answer on a new ticket are two. A ticket gets no more than
 * three automatic replies in any 24 hours, so a loop with another auto-responder sends
 * at most three a day; an agent's own replies don't count.
 */
const MAX_AUTOMATIC_REPLIES_PER_DAY = 3;

async function hasReachedDailyLimit(db: Db, workspaceId: Id, ticketId: Id, now: Date): Promise<boolean> {
  const dayAgo = isoTime(new Date(now.getTime() - DAY_MS));
  const recentReplies = await db
    .select({ authorId: messages.authorId })
    .from(messages)
    .where(and(eq(messages.workspaceId, workspaceId), eq(messages.ticketId, ticketId), eq(messages.kind, "reply"), gt(messages.createdAt, dayAgo)));
  let automaticReplies = 0;
  for (const reply of recentReplies) {
    if (await isAutomationAuthor(db, workspaceId, reply.authorId)) {
      automaticReplies += 1;
    }
  }
  return automaticReplies >= MAX_AUTOMATIC_REPLIES_PER_DAY;
}
