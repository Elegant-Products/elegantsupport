import { and, eq, inArray } from "drizzle-orm";
import { messagePreview } from "../../shared/message-preview";
import type { Id, TicketChannel, TicketStatus } from "../../shared/types";
import { runTogether, type Db, type Statement } from "../db/client";
import { agents, attachments, messages, tags, tickets, ticketTags, users } from "../db/schema";
import { RequestError } from "../lib/errors";
import { newId } from "../lib/ids";
import { takeTicketNumber, takenTicketNumber } from "./conversations";
import { firstMailbox, upsertCustomer } from "./customer-conversations";
import { checkAttachmentAllowed, putAttachmentFile, type AttachmentRow, type IncomingFile } from "./files";

/**
 * Conversations copied in from another helpdesk by an importer (the cloud edition's).
 * Each arrives whole and in the past: its customer, the ticket with its status and
 * times, every message with its time and files, and its tags, written in one batch.
 * Nothing reacts to it: no rules, webhooks, notifications, email, AI answers or live
 * events, since none of it is news. New conversations from customers still go through
 * createCustomerConversation.
 */

/** The author of a reply or note copied from another helpdesk who isn't one of this workspace's people. */
export const IMPORTED_AUTHOR_ID = "import";

export interface ImportedMessage {
  kind: "customer" | "reply" | "note";
  /** As the other helpdesk names them. A reply or note whose author's email is one of this workspace's people is theirs. */
  authorName: string;
  authorEmail: string;
  body: string;
  createdAt: string;
  files: IncomingFile[];
}

export interface ImportedConversation {
  subject: string;
  status: TicketStatus;
  channel: TicketChannel;
  customer: { email: string; name: string };
  createdAt: string;
  /** When it closed, for a closed conversation; the last message's time stands in when the other helpdesk doesn't say. */
  closedAt: string | null;
  tagNames: string[];
  /** Oldest first. */
  messages: ImportedMessage[];
}

export interface ImportedConversationResult {
  ticketId: Id;
  /** The customer was added by this conversation. */
  newCustomer: boolean;
  /** Files left out because they're programs or over the size limit. */
  skippedFiles: number;
}

const DEFAULT_TAG_COLOR = "slate";

/** The workspace's people by lower-case email, for the authors of replies and notes. */
async function agentIdsByEmail(db: Db, workspaceId: Id, emails: string[]): Promise<Map<string, Id>> {
  const byEmail = new Map<string, Id>();
  if (emails.length === 0) {
    return byEmail;
  }
  const rows = await db
    .select({ agentId: agents.id, email: users.email })
    .from(agents)
    .innerJoin(users, eq(users.id, agents.userId))
    .where(and(eq(agents.workspaceId, workspaceId), inArray(users.email, emails)));
  for (const row of rows) {
    byEmail.set(row.email, row.agentId);
  }
  return byEmail;
}

function staffEmails(conversation: ImportedConversation): string[] {
  const emails = new Set<string>();
  for (const message of conversation.messages) {
    if (message.kind !== "customer" && message.authorEmail !== "") {
      emails.add(message.authorEmail.trim().toLowerCase());
    }
  }
  return [...emails];
}

function authorIdOf(message: ImportedMessage, customerId: Id, agentIds: Map<string, Id>): Id {
  if (message.kind === "customer") {
    return customerId;
  }
  return agentIds.get(message.authorEmail.trim().toLowerCase()) ?? IMPORTED_AUTHOR_ID;
}

/** The workspace's tag with each name, ignoring case, made when there's none. A tag in Trash keeps its name, so it is the one linked. */
async function tagIdsFor(db: Db, workspaceId: Id, names: string[]): Promise<Id[]> {
  const existing = await db.select({ id: tags.id, name: tags.name }).from(tags).where(eq(tags.workspaceId, workspaceId));
  const byName = new Map<string, Id>();
  for (const tag of existing) {
    byName.set(tag.name.toLowerCase(), tag.id);
  }
  const ids = new Set<Id>();
  for (const rawName of names) {
    const name = rawName.trim();
    if (name === "") {
      continue;
    }
    let tagId = byName.get(name.toLowerCase());
    if (tagId === undefined) {
      tagId = newId("tg");
      await db.insert(tags).values({ id: tagId, workspaceId, name, color: DEFAULT_TAG_COLOR, trashedAt: null });
      byName.set(name.toLowerCase(), tagId);
    }
    ids.add(tagId);
  }
  return [...ids];
}

/** Stores the message's files in R2; ones the composer would refuse are left out and counted. */
async function storeFiles(env: Env, workspaceId: Id, messageId: Id, files: IncomingFile[], now: Date): Promise<{ rows: AttachmentRow[]; skipped: number }> {
  const rows: AttachmentRow[] = [];
  let skipped = 0;
  for (const file of files) {
    try {
      checkAttachmentAllowed(file);
    } catch {
      skipped += 1;
      continue;
    }
    rows.push(await putAttachmentFile(env, workspaceId, file, messageId, now));
  }
  return { rows, skipped };
}

/** The newest reply or customer message: the ticket's preview and its place in the lists. Notes leave both alone. */
function lastVisibleMessage(conversation: ImportedConversation): ImportedMessage | null {
  for (let index = conversation.messages.length - 1; index >= 0; index -= 1) {
    const message = conversation.messages[index];
    if (message.kind !== "note") {
      return message;
    }
  }
  return null;
}

function fileNamesOf(files: IncomingFile[]): string[] {
  const names: string[] = [];
  for (const file of files) {
    names.push(file.fileName);
  }
  return names;
}

function closedAtOf(conversation: ImportedConversation, lastMessageAt: string): string | null {
  if (conversation.status !== "closed") {
    return null;
  }
  return conversation.closedAt ?? lastMessageAt;
}

/** A chat from another helpdesk is long over. Other channels have no live chat. */
function chatColumns(channel: TicketChannel) {
  if (channel === "chat") {
    return { chatStatus: "ended" as const, chatCustomerOnline: false, chatWaitingSince: null, chatCustomerTyping: false };
  }
  return { chatStatus: null, chatCustomerOnline: false, chatWaitingSince: null, chatCustomerTyping: false };
}

/**
 * A row the importer keeps with each copied conversation, like the cloud's note of which
 * source conversation became which ticket. It is written in the same batch as the ticket,
 * after it (it may reference the ticket), so a key on it refuses a second copy, which undoes
 * the whole batch, and a crash can't leave one without the other.
 */
export type ImportRecord = (ticketId: Id) => Statement;

/** Copies one conversation in. The workspace needs a mailbox for it to land in. */
export async function importConversation(
  env: Env,
  db: Db,
  workspaceId: Id,
  conversation: ImportedConversation,
  now: Date,
  record?: ImportRecord,
): Promise<ImportedConversationResult> {
  if (conversation.messages.length === 0) {
    throw new RequestError(400, "A conversation needs at least one message to be imported.");
  }
  const mailboxId = await firstMailbox(db, workspaceId);
  const customer = await upsertCustomer(db, workspaceId, conversation.customer, now);
  const agentIds = await agentIdsByEmail(db, workspaceId, staffEmails(conversation));
  const tagIds = await tagIdsFor(db, workspaceId, conversation.tagNames);

  const ticketId = newId("tk");
  const lastVisible = lastVisibleMessage(conversation);
  const lastMessageAt = lastVisible?.createdAt ?? conversation.createdAt;
  const statements: Statement[] = [
    takeTicketNumber(db, workspaceId),
    db.insert(tickets).values({
      id: ticketId,
      workspaceId,
      number: takenTicketNumber(workspaceId),
      subject: conversation.subject.trim(),
      status: conversation.status,
      priority: "normal",
      assigneeKind: "none",
      assigneeAgentId: null,
      mailboxId,
      channel: conversation.channel,
      customerId: customer.id,
      preview: lastVisible ? messagePreview(lastVisible.body, fileNamesOf(lastVisible.files)) : "",
      lastMessageAt,
      messageCount: conversation.messages.length,
      unread: false,
      ...chatColumns(conversation.channel),
      snoozedUntil: null,
      mergedIntoTicketId: null,
      createdAt: conversation.createdAt,
      closedAt: closedAtOf(conversation, lastMessageAt),
      trashedAt: null,
    }),
  ];

  let skippedFiles = 0;
  for (const message of conversation.messages) {
    const messageId = newId("msg");
    statements.push(
      db.insert(messages).values({
        id: messageId,
        workspaceId,
        ticketId,
        kind: message.kind,
        authorId: authorIdOf(message, customer.id, agentIds),
        authorName: message.authorName,
        body: message.body,
        event: null,
        eventTicketId: null,
        eventDetail: null,
        ratingScore: null,
        ratingComment: null,
        signature: null,
        createdAt: message.createdAt,
      }),
    );
    const stored = await storeFiles(env, workspaceId, messageId, message.files, now);
    skippedFiles += stored.skipped;
    for (const row of stored.rows) {
      statements.push(db.insert(attachments).values(row));
    }
  }
  for (const tagId of tagIds) {
    statements.push(db.insert(ticketTags).values({ workspaceId, ticketId, tagId }));
  }
  if (record) {
    statements.push(record(ticketId));
  }
  await runTogether(db, statements);
  return { ticketId, newCustomer: customer.isNew, skippedFiles };
}
