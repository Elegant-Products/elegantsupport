import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { attachmentProblem } from "../../shared/attachments";
import type { Id } from "../../shared/types";
import { selectByIds, type Db } from "../db/client";
import { inOpenWorkspace } from "../db/open-workspaces";
import { attachments, emailMessages, mailboxes, messages, tickets } from "../db/schema";
import { newId } from "../lib/ids";
import { isoTime } from "../lib/time";
import { announceCustomerMessage, saveCustomerMessage } from "./customer-messages";
import { createCustomerConversation } from "./customer-conversations";
import { originalEmailStorageKey } from "../lib/storage-keys";
import { putAttachmentFile, type IncomingFile } from "./files";
import { getTicketSummary } from "./ticket-records";

/**
 * A customer's email arriving (email/receive-email.ts parses it): find the mailbox,
 * then the ticket it answers, or start a new one; then the customer, the message, its
 * attachments and the original email; then tell everyone who needs to know.
 */

export interface EmailAddress {
  /** In lower case. */
  address: string;
  /** Empty when the header gives none. */
  name: string;
}

export interface InboundEmail {
  fromAddress: string;
  fromName: string;
  /** Where the sender asks for answers, when that isn't the From address. */
  replyTo: EmailAddress | null;
  subject: string;
  /** Its own Message-ID, without angle brackets; null when it has none. */
  headerMessageId: string | null;
  /** In-Reply-To and References, without angle brackets, newest last. */
  referencedIds: string[];
  /** The customer's words, without the quoted conversation and signature. */
  body: string;
  /** An auto-reply, a bounce or bulk mail (email/receive-email.ts → isAutomaticEmail). */
  automatic: boolean;
  files: IncomingFile[];
  /** The email as it arrived. */
  original: Uint8Array;
}

export type InboundOutcome = { kind: "ignored"; reason: "automatic" | "ownMail" | "duplicate" } | { kind: "added"; ticketId: Id; newTicket: boolean };

type MailboxRow = typeof mailboxes.$inferSelect;

// ---------- The mailbox ----------

/**
 * The mailbox by its inbound address, or by its support address when Email Routing
 * delivers the support domain's mail straight here. Only a confirmed support address
 * counts: one workspace at most has confirmed it, so mail never goes to a workspace
 * that only claims the address.
 */
export async function findMailbox(db: Db, recipient: string): Promise<MailboxRow | null> {
  const byInbound = await db.query.mailboxes.findFirst({ where: and(eq(mailboxes.forwardingAddress, recipient), inOpenWorkspace(mailboxes.workspaceId)) });
  if (byInbound) {
    return byInbound;
  }
  const bySupport = await db.query.mailboxes.findFirst({
    where: and(sql`lower(${mailboxes.supportAddress}) = ${recipient}`, eq(mailboxes.supportAddressConfirmed, true), inOpenWorkspace(mailboxes.workspaceId)),
  });
  return bySupport ?? null;
}

/** One of our mailboxes' support or inbound addresses. Taking mail from it, or answering it, would start a loop. */
async function isOwnAddress(db: Db, workspaceId: Id, address: string): Promise<boolean> {
  const own = await db
    .select({ id: mailboxes.id })
    .from(mailboxes)
    .where(and(eq(mailboxes.workspaceId, workspaceId), sql`(lower(${mailboxes.supportAddress}) = ${address} OR ${mailboxes.forwardingAddress} = ${address})`))
    .limit(1);
  return own.length > 0;
}

/**
 * Gmail sends its forwarding confirmation before forwarding is on: the owner has to open
 * it and click its link first. So it becomes a conversation, but doesn't prove that the
 * mailbox's mail is being forwarded.
 */
function isGmailForwardingConfirmation(fromAddress: string): boolean {
  return fromAddress === "forwarding-noreply@google.com";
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

/** The ticket of the newest email the headers name. A long thread's References can name hundreds, so they're looked up in chunks. */
async function ticketByHeaders(db: Db, workspaceId: Id, referencedIds: string[]): Promise<Id | null> {
  const newestPerChunk = await selectByIds(referencedIds, (chunk) =>
    db
      .select({ ticketId: emailMessages.ticketId, createdAt: emailMessages.createdAt })
      .from(emailMessages)
      .where(and(eq(emailMessages.workspaceId, workspaceId), inArray(emailMessages.headerMessageId, chunk)))
      .orderBy(desc(emailMessages.createdAt))
      .limit(1),
  );
  let newest: { ticketId: Id; createdAt: string } | null = null;
  for (const row of newestPerChunk) {
    if (newest === null || row.createdAt > newest.createdAt) {
      newest = row;
    }
  }
  return newest?.ticketId ?? null;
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
 * in Trash takes no more mail, so a new one starts. (saveCustomerMessage follows a merge.)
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

// ---------- Files ----------

/**
 * Puts the email's files in R2 as uploads waiting for their message, which
 * saveCustomerMessage then takes. Programs and files over the limit are left out, as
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

// ---------- Putting it together ----------

/**
 * Takes one email in: a reply goes on in its ticket (saveCustomerMessage, then
 * announceCustomerMessage once the original is kept), anything else
 * starts a conversation (createCustomerConversation). Mail that is automatic, ours, or
 * already here is dropped without a bounce, so no loop starts.
 */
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
  if (await isOwnAddress(db, workspaceId, email.fromAddress)) {
    return { kind: "ignored", reason: "ownMail" };
  }
  if (await alreadyReceived(db, workspaceId, email.headerMessageId)) {
    return { kind: "ignored", reason: "duplicate" };
  }

  const threadId = await findThread(db, workspaceId, email, replyTag);
  if (!mailbox.forwardingVerified && !isGmailForwardingConfirmation(email.fromAddress)) {
    await db.update(mailboxes).set({ forwardingVerified: true }).where(eq(mailboxes.id, mailbox.id));
  }
  const attachmentIds = await storeFiles(env, db, workspaceId, email.files, now);
  if (threadId === null) {
    const messageId = await startConversation(env, db, mailbox, email, attachmentIds, now);
    const ticketId = await recordOriginal(env, db, workspaceId, email, messageId, now);
    return { kind: "added", ticketId, newTicket: true };
  }
  const sender = { email: email.fromAddress, name: email.fromName };
  const saved = await saveCustomerMessage(db, workspaceId, threadId, { body: email.body, attachmentIds, sender }, now);
  // Kept before the rules run, so a rule's automatic reply can see this customer has now written in by email.
  const ticketId = await recordOriginal(env, db, workspaceId, email, saved.messageId, now);
  await announceCustomerMessage(env, db, workspaceId, saved);
  return { kind: "added", ticketId, newTicket: false };
}

/**
 * Who a new conversation is with. A website form emails from the site's own address, with
 * the visitor in Reply-To, so Reply-To wins over From. sentFrom then keeps the From address.
 */
async function customerOf(db: Db, workspaceId: Id, email: InboundEmail): Promise<{ customer: { email: string; name: string }; sentFrom: string | null }> {
  if (email.replyTo !== null && !(await isOwnAddress(db, workspaceId, email.replyTo.address))) {
    return { customer: { email: email.replyTo.address, name: email.replyTo.name }, sentFrom: email.fromAddress };
  }
  return { customer: { email: email.fromAddress, name: email.fromName }, sentFrom: null };
}

async function startConversation(env: Env, db: Db, mailbox: MailboxRow, email: InboundEmail, attachmentIds: Id[], now: Date): Promise<Id> {
  const { customer, sentFrom } = await customerOf(db, mailbox.workspaceId, email);
  const conversation = await createCustomerConversation(
    env,
    db,
    mailbox.workspaceId,
    {
      channel: "email",
      mailboxId: mailbox.id,
      customer,
      sentFrom,
      subject: email.subject,
      body: email.body,
      attachmentIds,
      turnstilePassed: false,
      widgetVisitorId: null,
    },
    now,
  );
  return conversation.messageId;
}

/** Keeps the email as it arrived, under its Message-ID, so a later reply can name it. Returns the ticket the message landed in. */
async function recordOriginal(env: Env, db: Db, workspaceId: Id, email: InboundEmail, messageId: Id, now: Date): Promise<Id> {
  const message = await db.query.messages.findFirst({
    where: and(eq(messages.workspaceId, workspaceId), eq(messages.id, messageId)),
    columns: { ticketId: true },
  });
  if (!message) {
    throw new Error(`Message ${messageId} was just added but can't be found.`);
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
  return message.ticketId;
}
