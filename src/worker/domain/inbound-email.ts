import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { attachmentProblem } from "../../shared/attachments";
import type { Id } from "../../shared/types";
import { runTogether, type Db, type Statement } from "../db/client";
import { attachments, customers, emailMessages, mailboxes, messages, tickets } from "../db/schema";
import { emitWebhookEvent, runAutomations } from "../hooks/automations";
import { newId } from "../lib/ids";
import { isoTime } from "../lib/time";
import { nextTicketNumber } from "./conversations";
import { addCustomerMessage } from "./customer-messages";
import { emitConversationEvent } from "./ticket-effects";
import { originalEmailStorageKey } from "../lib/storage-keys";
import { putAttachmentFile, type IncomingFile } from "./files";
import { getTicketSummary } from "./ticket-records";

/**
 * A customer's email arriving (email/receive-email.ts parses it): find the mailbox,
 * then the ticket it answers, or start a new one; then the customer, the message, its
 * attachments and the original email; then tell everyone who needs to know.
 */

export interface InboundEmail {
  fromAddress: string;
  fromName: string;
  subject: string;
  /** Its own Message-ID, without angle brackets; null when it has none. */
  headerMessageId: string | null;
  /** In-Reply-To and References, without angle brackets, newest last. */
  referencedIds: string[];
  /** The customer's words, without the quoted conversation and signature. */
  body: string;
  /** An auto-reply, a bounce or bulk mail: Auto-Submitted or Precedence says so. */
  automatic: boolean;
  files: IncomingFile[];
  /** The email as it arrived. */
  original: Uint8Array;
}

export type InboundOutcome =
  { kind: "noMailbox" } | { kind: "ignored"; reason: "automatic" | "ownMail" | "duplicate" } | { kind: "added"; ticketId: Id; newTicket: boolean };

type MailboxRow = typeof mailboxes.$inferSelect;
type CustomerRow = typeof customers.$inferSelect;

const NO_SUBJECT = "(No subject)";

// ---------- The mailbox ----------

/**
 * The mailbox by its inbound address, or by its support address when Email Routing
 * delivers the support domain's mail straight here. A support address more than one
 * workspace claims is never guessed at.
 */
export async function findMailbox(db: Db, recipient: string): Promise<MailboxRow | null> {
  const byInbound = await db.query.mailboxes.findFirst({ where: eq(mailboxes.forwardingAddress, recipient) });
  if (byInbound) {
    return byInbound;
  }
  const bySupport = await db
    .select()
    .from(mailboxes)
    .where(sql`lower(${mailboxes.supportAddress}) = ${recipient}`)
    .limit(2);
  if (bySupport.length === 1) {
    return bySupport[0];
  }
  return null;
}

/** Our own reply coming back to us, from a mailbox's support or inbound address, would start a loop. */
async function isOwnMail(db: Db, workspaceId: Id, fromAddress: string): Promise<boolean> {
  const own = await db
    .select({ id: mailboxes.id })
    .from(mailboxes)
    .where(
      and(
        eq(mailboxes.workspaceId, workspaceId),
        sql`(lower(${mailboxes.supportAddress}) = ${fromAddress} OR ${mailboxes.forwardingAddress} = ${fromAddress})`,
      ),
    )
    .limit(1);
  return own.length > 0;
}

async function alreadyReceived(db: Db, workspaceId: Id, headerMessageId: string | null): Promise<boolean> {
  if (headerMessageId === null) {
    return false;
  }
  const found = await db.query.emailMessages.findFirst({
    where: and(eq(emailMessages.workspaceId, workspaceId), eq(emailMessages.headerMessageId, headerMessageId)),
  });
  return found !== undefined;
}

// ---------- The ticket it answers ----------

async function ticketByHeaders(db: Db, workspaceId: Id, referencedIds: string[]): Promise<Id | null> {
  if (referencedIds.length === 0) {
    return null;
  }
  const [row] = await db
    .select({ ticketId: emailMessages.ticketId })
    .from(emailMessages)
    .where(and(eq(emailMessages.workspaceId, workspaceId), inArray(emailMessages.headerMessageId, referencedIds)))
    .orderBy(desc(emailMessages.createdAt))
    .limit(1);
  return row?.ticketId ?? null;
}

/** The +tag of a reply address is the ticket's id (email/reply-email.ts). */
async function ticketByReplyTag(db: Db, workspaceId: Id, tag: string | null): Promise<Id | null> {
  if (tag === null) {
    return null;
  }
  const row = await db.query.tickets.findFirst({ where: and(eq(tickets.workspaceId, workspaceId), eq(tickets.id, tag)), columns: { id: true } });
  return row?.id ?? null;
}

/**
 * Threading: In-Reply-To and References first, then the reply address's +tag. A ticket
 * in Trash takes no more mail, so a new one starts. (addCustomerMessage follows a merge.)
 */
async function findThread(db: Db, workspaceId: Id, email: InboundEmail, replyTag: string | null): Promise<Id | null> {
  const ticketId = (await ticketByHeaders(db, workspaceId, email.referencedIds)) ?? (await ticketByReplyTag(db, workspaceId, replyTag));
  if (ticketId === null) {
    return null;
  }
  const ticket = await getTicketSummary(db, workspaceId, ticketId);
  if (ticket.trashedAt !== null) {
    return null;
  }
  return ticketId;
}

// ---------- The customer ----------

interface Sender {
  id: Id;
  name: string;
  email: string;
  isNew: boolean;
  /** The insert for a new customer, or the new name for one still known only by their address. */
  statements: Statement[];
}

/**
 * The customer with this address, or a new one named from the email. A customer
 * still known only by their address takes the name their email gives. A customer in
 * Trash still gets their mail: it must not be lost.
 */
function senderOf(db: Db, workspaceId: Id, existing: CustomerRow | undefined, email: InboundEmail, now: Date): Sender {
  const name = email.fromName.trim();
  if (!existing) {
    const id = newId("cu");
    const customerName = name || email.fromAddress;
    const insert = db.insert(customers).values({
      id,
      workspaceId,
      name: customerName,
      email: email.fromAddress,
      company: null,
      licence: null,
      createdAt: isoTime(now),
      lastSeenAt: null,
      trashedAt: null,
    });
    return { id, name: customerName, email: email.fromAddress, isNew: true, statements: [insert] };
  }
  const knownOnlyByAddress = existing.name === existing.email;
  if (knownOnlyByAddress && name !== "") {
    const rename = db.update(customers).set({ name }).where(eq(customers.id, existing.id));
    return { id: existing.id, name, email: existing.email, isNew: false, statements: [rename] };
  }
  return { id: existing.id, name: existing.name, email: existing.email, isNew: false, statements: [] };
}

// ---------- Files ----------

/**
 * Puts the email's files in R2 as uploads waiting for their message, which
 * addCustomerMessage then takes. Programs and files over the limit are left out, as
 * the composer would refuse them; the original email still has them.
 */
async function storeFiles(env: Env, db: Db, workspaceId: Id, files: IncomingFile[], now: Date): Promise<Id[]> {
  const ids: Id[] = [];
  for (const file of files) {
    const problem = attachmentProblem({ name: file.fileName, size: file.bytes.byteLength, type: file.contentType });
    if (problem === null) {
      const row = await putAttachmentFile(env, workspaceId, file, null, now);
      await db.insert(attachments).values(row);
      ids.push(row.id);
    }
  }
  return ids;
}

// ---------- A new ticket ----------

function newTicketStatement(db: Db, workspaceId: Id, ticketId: Id, mailbox: MailboxRow, customerId: Id, subject: string, now: Date): Statement {
  const at = isoTime(now);
  return db.insert(tickets).values({
    id: ticketId,
    workspaceId,
    number: nextTicketNumber(workspaceId),
    subject,
    status: "open",
    priority: "normal",
    assigneeKind: "none",
    assigneeAgentId: null,
    mailboxId: mailbox.id,
    channel: "email",
    customerId,
    preview: "",
    lastMessageAt: at,
    messageCount: 0,
    unread: true,
    chatStatus: null,
    chatCustomerOnline: false,
    chatWaitingSince: null,
    chatCustomerTyping: false,
    snoozedUntil: null,
    mergedIntoTicketId: null,
    createdAt: at,
    trashedAt: null,
  });
}

/** A new conversation: webhooks hear about it (and about a new customer), then "created" rules run. */
async function announceNewConversation(env: Env, db: Db, workspaceId: Id, ticketId: Id, sender: Sender): Promise<void> {
  const ticket = await getTicketSummary(db, workspaceId, ticketId);
  if (sender.isNew) {
    await emitWebhookEvent(env, db, workspaceId, "customer.created", { customer: { id: sender.id, name: sender.name, email: sender.email } });
  }
  await emitConversationEvent(env, db, workspaceId, "conversation.created", ticket, {});
  await runAutomations(env, db, workspaceId, "conversation_created", ticketId);
}

// ---------- Putting it together ----------

/** Takes one email in. Mail that is automatic, ours, or already here is dropped without a bounce, so no loop starts. */
export async function acceptInboundEmail(
  env: Env,
  db: Db,
  email: InboundEmail,
  replyTag: string | null,
  mailbox: MailboxRow,
  now: Date,
): Promise<InboundOutcome> {
  const workspaceId = mailbox.workspaceId;
  if (email.automatic) {
    return { kind: "ignored", reason: "automatic" };
  }
  if (await isOwnMail(db, workspaceId, email.fromAddress)) {
    return { kind: "ignored", reason: "ownMail" };
  }
  if (await alreadyReceived(db, workspaceId, email.headerMessageId)) {
    return { kind: "ignored", reason: "duplicate" };
  }

  const threadId = await findThread(db, workspaceId, email, replyTag);
  const existingCustomer = await db.query.customers.findFirst({ where: and(eq(customers.workspaceId, workspaceId), eq(customers.email, email.fromAddress)) });
  const sender = senderOf(db, workspaceId, existingCustomer, email, now);
  const statements: Statement[] = [...sender.statements];
  let ticketId = threadId;
  if (ticketId === null) {
    ticketId = newId("tk");
    statements.push(newTicketStatement(db, workspaceId, ticketId, mailbox, sender.id, email.subject.trim() || NO_SUBJECT, now));
  }
  if (!mailbox.forwardingVerified) {
    statements.push(db.update(mailboxes).set({ forwardingVerified: true }).where(eq(mailboxes.id, mailbox.id)));
  }
  await runTogether(db, statements);

  const attachmentIds = await storeFiles(env, db, workspaceId, email.files, now);
  const messageId = await addCustomerMessage(env, db, workspaceId, ticketId, { body: email.body, attachmentIds }, now);
  await recordOriginal(env, db, workspaceId, email, messageId, now);

  if (threadId === null) {
    await announceNewConversation(env, db, workspaceId, ticketId, sender);
  }
  return { kind: "added", ticketId, newTicket: threadId === null };
}

/** Keeps the email as it arrived, under its Message-ID, so a later reply can name it. */
async function recordOriginal(env: Env, db: Db, workspaceId: Id, email: InboundEmail, messageId: Id, now: Date): Promise<void> {
  const message = await db.query.messages.findFirst({
    where: and(eq(messages.workspaceId, workspaceId), eq(messages.id, messageId)),
    columns: { ticketId: true },
  });
  if (!message) {
    return;
  }
  const emailId = newId("em");
  const originalKey = originalEmailStorageKey(workspaceId, emailId);
  await env.FILES.put(originalKey, email.original, { httpMetadata: { contentType: "message/rfc822" } });
  await db.insert(emailMessages).values({
    id: emailId,
    workspaceId,
    ticketId: message.ticketId,
    messageId,
    direction: "inbound",
    // Mail without a Message-ID still keeps its original; nothing can answer it by id.
    headerMessageId: email.headerMessageId ?? `${emailId}@no-message-id.invalid`,
    originalStorageKey: originalKey,
    createdAt: isoTime(now),
  });
}
