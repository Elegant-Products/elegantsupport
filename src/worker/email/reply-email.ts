import { and, asc, eq, inArray, lte, ne } from "drizzle-orm";
import { replyGoesByEmail } from "../../shared/signature";
import { AI_AUTHOR_ID } from "../ai/author";
import type { Id, TicketSummary } from "../../shared/types";
import type { Db } from "../db/client";
import { attachments, automationRules, customers, emailMessages, mailboxes, messages, workspaces } from "../db/schema";
import { AUTOMATION_AUTHOR_ID } from "../domain/automation-engine";
import { recordReplySent } from "../domain/email-delivery";
import { getTicketSummary } from "../domain/ticket-records";
import { newId } from "../lib/ids";
import { isoTime } from "../lib/time";
import { addressPart, domainOf, formatAddress, withPlusTag } from "./addresses";
import { emailHtml, emailText } from "./email-body";
import { isUnverifiedSender } from "./postmark";
import { sendEmail, type EmailFile, type OutgoingEmail, type SentEmail } from "./send";

/**
 * An agent's reply on an email ticket, as the email the customer gets:
 * - From: the author's name at the mailbox's support address. A reply an automation
 *   or the AI teammate wrote comes from the workspace's name and says it was automatic.
 *   Until the support address is confirmed (domain/mailboxes.ts), the same name at the
 *   install's own address (SYSTEM_EMAIL_FROM) instead, so no workspace can send as an
 *   address it hasn't shown it reads. A confirmed address whose domain Postmark can't
 *   send from yet (its DKIM isn't set up) also falls back to the install's address, so
 *   the reply still reaches the customer; the Mailboxes page shows the missing records.
 * - The reply, then the signature filled in when the reply was added (message.signature).
 * - Message-ID, In-Reply-To and References, so the customer's mail program keeps
 *   the conversation together and their answer finds its way back to the ticket.
 * - Reply-To: the mailbox's inbound address with the ticket's id as its +tag, for
 *   mail programs that drop those headers.
 * - The message's attachments, read from R2.
 */

type MessageRow = typeof messages.$inferSelect;
type MailboxRow = typeof mailboxes.$inferSelect;

/** How many earlier Message-IDs References carries: enough to thread, short enough for every server. */
const MAX_REFERENCES = 20;

interface ReplyContext {
  message: MessageRow;
  ticket: TicketSummary;
  mailbox: MailboxRow;
  customerEmail: string;
  workspaceName: string;
  writtenByAutomation: boolean;
}

async function alreadySent(db: Db, workspaceId: Id, messageId: Id): Promise<boolean> {
  const sent = await db.query.emailMessages.findFirst({
    where: and(eq(emailMessages.workspaceId, workspaceId), eq(emailMessages.messageId, messageId), eq(emailMessages.direction, "outbound")),
  });
  return sent !== undefined;
}

/** "automation", the AI teammate, or the id of one of the workspace's automation rules. */
async function isAutomationAuthor(db: Db, workspaceId: Id, authorId: string): Promise<boolean> {
  if (authorId === AUTOMATION_AUTHOR_ID || authorId === AI_AUTHOR_ID) {
    return true;
  }
  const rule = await db.query.automationRules.findFirst({ where: and(eq(automationRules.workspaceId, workspaceId), eq(automationRules.id, authorId)) });
  return rule !== undefined;
}

/** Everything the email needs, or null when this message doesn't go by email: a note, a reply in a live chat, or one already sent. */
async function loadReply(db: Db, workspaceId: Id, ticketId: Id, messageId: Id): Promise<ReplyContext | null> {
  const message = await db.query.messages.findFirst({
    where: and(eq(messages.workspaceId, workspaceId), eq(messages.ticketId, ticketId), eq(messages.id, messageId)),
  });
  if (!message || message.kind !== "reply") {
    return null;
  }
  const ticket = await getTicketSummary(db, workspaceId, ticketId);
  if (!replyGoesByEmail(ticket.chat) || (await alreadySent(db, workspaceId, messageId))) {
    return null;
  }
  const mailbox = await db.query.mailboxes.findFirst({ where: and(eq(mailboxes.workspaceId, workspaceId), eq(mailboxes.id, ticket.mailboxId)) });
  const customer = await db.query.customers.findFirst({ where: and(eq(customers.workspaceId, workspaceId), eq(customers.id, ticket.customerId)) });
  const workspace = await db.query.workspaces.findFirst({ where: eq(workspaces.id, workspaceId) });
  if (!mailbox || !customer || !workspace) {
    throw new Error(`Ticket ${ticketId} is missing its mailbox, customer or workspace.`);
  }
  return {
    message,
    ticket,
    mailbox,
    customerEmail: customer.email,
    workspaceName: workspace.name,
    writtenByAutomation: await isAutomationAuthor(db, workspaceId, message.authorId),
  };
}

/** The author's name; an automation's reply comes from the workspace instead of the rule. */
function senderName(reply: ReplyContext): string {
  if (reply.writtenByAutomation) {
    return reply.workspaceName;
  }
  return reply.message.authorName;
}

/** The mailbox's support address once it's confirmed; until then the install's own. */
function senderAddress(env: Env, mailbox: MailboxRow): string {
  if (mailbox.supportAddressConfirmed) {
    return mailbox.supportAddress;
  }
  return addressPart(env.SYSTEM_EMAIL_FROM);
}

/**
 * Sends the reply from its sender address. When Postmark won't send from a support
 * address because its domain isn't verified yet, sends it again from the install's own.
 */
async function sendReply(env: Env, db: Db, email: OutgoingEmail, senderName: string, now: Date): Promise<SentEmail> {
  const fallbackFrom = formatAddress(senderName, addressPart(env.SYSTEM_EMAIL_FROM));
  try {
    return await sendEmail(env, db, email, now);
  } catch (error) {
    const canFallBack = isUnverifiedSender(error) && email.from !== fallbackFrom;
    if (!canFallBack) {
      throw error;
    }
    console.warn(`Postmark can't send from ${email.from} yet; the reply goes from ${fallbackFrom}`, error);
    return sendEmail(env, db, { ...email, from: fallbackFrom }, now);
  }
}

/** The first email of a conversation an agent started keeps its subject; every later one is "Re:". */
async function subjectFor(db: Db, reply: ReplyContext): Promise<string> {
  const subject = reply.ticket.subject;
  const earlier = await db
    .select({ id: messages.id })
    .from(messages)
    .where(
      and(
        eq(messages.ticketId, reply.ticket.id),
        ne(messages.id, reply.message.id),
        inArray(messages.kind, ["customer", "reply"]),
        lte(messages.createdAt, reply.message.createdAt),
      ),
    )
    .limit(1);
  if (earlier.length === 0 || /^re:/i.test(subject)) {
    return subject;
  }
  return `Re: ${subject}`;
}

/** The ticket's earlier emails' Message-IDs, oldest first, for In-Reply-To and References. */
async function earlierMessageIds(db: Db, workspaceId: Id, ticketId: Id): Promise<string[]> {
  const rows = await db
    .select({ headerMessageId: emailMessages.headerMessageId })
    .from(emailMessages)
    .where(and(eq(emailMessages.workspaceId, workspaceId), eq(emailMessages.ticketId, ticketId)))
    .orderBy(asc(emailMessages.createdAt));
  const ids: string[] = [];
  for (const row of rows) {
    ids.push(row.headerMessageId);
  }
  return ids.slice(-MAX_REFERENCES);
}

function threadingHeaders(ownId: string, earlier: string[], automatic: boolean): Record<string, string> {
  const headers: Record<string, string> = { "Message-ID": `<${ownId}>` };
  const last = earlier.at(-1);
  if (last) {
    headers["In-Reply-To"] = `<${last}>`;
    headers.References = earlier.map((id) => `<${id}>`).join(" ");
  }
  if (automatic) {
    // RFC 3834: tells the customer's own auto-responder not to answer.
    headers["Auto-Submitted"] = "auto-replied";
  }
  return headers;
}

async function readFiles(env: Env, db: Db, workspaceId: Id, messageId: Id): Promise<EmailFile[]> {
  const rows = await db
    .select()
    .from(attachments)
    .where(and(eq(attachments.workspaceId, workspaceId), eq(attachments.messageId, messageId)))
    .orderBy(asc(attachments.createdAt));
  const files: EmailFile[] = [];
  for (const row of rows) {
    const object = await env.FILES.get(row.storageKey);
    if (!object) {
      throw new Error(`Attachment ${row.id} has no file in R2.`);
    }
    files.push({ fileName: row.fileName, contentType: row.contentType, bytes: new Uint8Array(await object.arrayBuffer()) });
  }
  return files;
}

/** The reply's text, then its signature when it has one. */
function bodyParts(message: MessageRow): string[] {
  const parts = [message.body];
  if (message.signature) {
    parts.push(message.signature);
  }
  return parts;
}

/**
 * Sends one reply and records its Message-ID on the ticket. Does nothing for a message
 * that doesn't go by email or was already sent, so a retry never sends it twice.
 * Throws when the send fails; sendReplyEmail (hooks/email.ts) decides whether to retry.
 */
export async function deliverReplyEmail(env: Env, db: Db, workspaceId: Id, ticketId: Id, messageId: Id, now: Date): Promise<void> {
  const reply = await loadReply(db, workspaceId, ticketId, messageId);
  if (!reply) {
    return;
  }
  const inboundDomain = domainOf(reply.mailbox.forwardingAddress);
  const ownId = `${messageId}.${ticketId}@${inboundDomain}`;
  const earlier = await earlierMessageIds(db, workspaceId, ticketId);
  const parts = bodyParts(reply.message);
  const name = senderName(reply);
  const sent = await sendReply(
    env,
    db,
    {
      workspaceId,
      from: formatAddress(name, senderAddress(env, reply.mailbox)),
      to: reply.customerEmail,
      replyTo: formatAddress(reply.workspaceName, withPlusTag(reply.mailbox.forwardingAddress, ticketId)),
      subject: await subjectFor(db, reply),
      text: emailText(parts),
      html: emailHtml(parts),
      headers: threadingHeaders(ownId, earlier, reply.writtenByAutomation),
      attachments: await readFiles(env, db, workspaceId, messageId),
    },
    name,
    now,
  );
  const headerIds = [ownId];
  if (sent.providerMessageId) {
    // Postmark keeps the Message-ID it's given; its own id is kept as well, in case a
    // mail program answers that one.
    headerIds.push(`${sent.providerMessageId}@mtasv.net`);
  }
  for (const headerMessageId of headerIds) {
    await db
      .insert(emailMessages)
      .values({
        id: newId("em"),
        workspaceId,
        ticketId,
        messageId,
        direction: "outbound",
        headerMessageId,
        originalStorageKey: null,
        createdAt: isoTime(now),
      })
      .onConflictDoNothing();
  }
  await recordReplySent(db, workspaceId, messageId, sent.providerMessageId);
}
