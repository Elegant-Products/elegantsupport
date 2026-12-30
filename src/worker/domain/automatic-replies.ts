import { and, eq, gt, isNull } from "drizzle-orm";
import { replyGoesByEmail } from "../../shared/signature";
import type { Id, TicketSummary } from "../../shared/types";
import { AI_AUTHOR_ID, AUTOMATION_AUTHOR_ID } from "../ai/author";
import type { Db } from "../db/client";
import { automationRules, customers, emailMessages, messages, tickets } from "../db/schema";
import { isoTime } from "../lib/time";
import { isUnreadAddress } from "./automated-senders";

/**
 * "yes", or why not: a no-reply or bounce address, the ticket's daily limit, or an address
 * from a contact form, a chat or an email's Reply-To that didn't pass Turnstile and hasn't
 * written in by email.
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
 * The same goes for an email whose customer is its Reply-To: a website form puts whatever
 * its visitor typed there.
 *
 * No automatic reply goes to a no-reply or bounce address, where it would go nowhere or
 * start a loop. And a ticket gets at most MAX_AUTOMATIC_REPLIES_PER_DAY in any 24 hours, so
 * two auto-responders answering each other send at most that many before a person steps in.
 */
export async function mayReplyAutomatically(db: Db, workspaceId: Id, ticket: TicketSummary, now: Date): Promise<AutomaticReplyVerdict> {
  // A reply to a customer who is in the chat appears there, not in an inbox.
  if (!replyGoesByEmail(ticket.chat)) {
    return "yes";
  }
  if (await hasReachedDailyLimit(db, workspaceId, ticket.id, now)) {
    return "dailyLimit";
  }
  return mayEmailAutomatically(db, workspaceId, ticket);
}

/**
 * Whether an automatic reply may go to the customer's address. Asked again as the email
 * goes: a customer who was in the chat when the reply was written may have left since.
 */
export async function mayEmailAutomatically(db: Db, workspaceId: Id, ticket: TicketSummary): Promise<Exclude<AutomaticReplyVerdict, "dailyLimit">> {
  if (isUnreadAddress(await customerEmailOf(db, workspaceId, ticket.customerId))) {
    return "unreadAddress";
  }
  const source = await sourceOf(db, workspaceId, ticket.id);
  const wroteFromTheirAddress = ticket.channel === "email" && !source.customerFromReplyTo;
  if (wroteFromTheirAddress || source.turnstilePassed) {
    return "yes";
  }
  if (await hasWrittenInByEmail(db, workspaceId, ticket.customerId)) {
    return "yes";
  }
  return "unverifiedAddress";
}

async function customerEmailOf(db: Db, workspaceId: Id, customerId: Id): Promise<string> {
  const customer = await db.query.customers.findFirst({
    columns: { email: true },
    where: and(eq(customers.workspaceId, workspaceId), eq(customers.id, customerId)),
  });
  return customer?.email ?? "";
}

/** What is known about where the ticket's customer address came from. */
async function sourceOf(db: Db, workspaceId: Id, ticketId: Id): Promise<{ turnstilePassed: boolean; customerFromReplyTo: boolean }> {
  const row = await db.query.tickets.findFirst({
    columns: { turnstilePassed: true, customerFromReplyTo: true },
    where: and(eq(tickets.workspaceId, workspaceId), eq(tickets.id, ticketId)),
  });
  if (!row) {
    throw new Error(`Ticket ${ticketId} can't be found.`);
  }
  return row;
}

/** An email that arrived from the customer's own address (not someone else on a thread), on any of their tickets. */
async function hasWrittenInByEmail(db: Db, workspaceId: Id, customerId: Id): Promise<boolean> {
  const found = await db
    .select({ id: emailMessages.id })
    .from(emailMessages)
    .innerJoin(messages, eq(messages.id, emailMessages.messageId))
    .where(
      and(eq(emailMessages.workspaceId, workspaceId), eq(emailMessages.direction, "inbound"), eq(messages.authorId, customerId), isNull(messages.senderEmail)),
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

/** Whether a person or the AI teammate answered the customer. The out-of-hours reply and rules' saved replies don't count. */
export async function hasBeenAnswered(db: Db, workspaceId: Id, ticketId: Id): Promise<boolean> {
  const replies = await db
    .selectDistinct({ authorId: messages.authorId })
    .from(messages)
    .where(and(eq(messages.workspaceId, workspaceId), eq(messages.ticketId, ticketId), eq(messages.kind, "reply")));
  for (const { authorId } of replies) {
    if (authorId === AI_AUTHOR_ID || !(await isAutomationAuthor(db, workspaceId, authorId))) {
      return true;
    }
  }
  return false;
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
