import { and, asc, eq, gt, inArray, isNull, type SQL, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/sqlite-core";
import type { Assignee, Attachment, Id, LiveChat, Message, MessageDelivery, Ticket, TicketRef, TicketSummary } from "../../shared/types";
import type { Db } from "../db/client";
import { attachments, customers, messages, tickets, widgetVisitors } from "../db/schema";
import { notFound } from "../lib/errors";

/**
 * Reading tickets and their threads, and the one place their rows become the API's
 * TicketSummary, Ticket and Message. Every read is scoped by workspace.
 */

const mergedInto = alias(tickets, "merged_into");
const eventTicket = alias(tickets, "event_ticket");

/** The ticket's tags, oldest link first, without tags in Trash. Links to those are kept so a restored tag comes back. */
const visibleTagIdsJson = sql<string>`(
  SELECT json_group_array(tag_id) FROM (
    SELECT ticket_tag.tag_id FROM ticket_tags AS ticket_tag
      JOIN tags AS tag ON tag.id = ticket_tag.tag_id
     WHERE ticket_tag.ticket_id = ${tickets.id} AND tag.trashed_at IS NULL
     ORDER BY ticket_tag.rowid))`;

const summaryColumns = {
  ticket: tickets,
  customerName: customers.name,
  customerEmail: customers.email,
  visitorVerifiedEmail: widgetVisitors.verifiedEmail,
  mergedIntoNumber: mergedInto.number,
  tagIdsJson: visibleTagIdsJson,
};

type TicketRow = typeof tickets.$inferSelect;

interface SummaryRow {
  ticket: TicketRow;
  customerName: string;
  customerEmail: string;
  /** The address the widget's visitor confirmed with a code; null without a visitor, or until they do. */
  visitorVerifiedEmail: string | null;
  mergedIntoNumber: number | null;
  tagIdsJson: string;
}

function toAssignee(row: TicketRow): Assignee {
  if (row.assigneeKind === "agent" && row.assigneeAgentId !== null) {
    return { kind: "agent", agentId: row.assigneeAgentId };
  }
  if (row.assigneeKind === "ai") {
    return { kind: "ai" };
  }
  return { kind: "none" };
}

function toLiveChat(row: TicketRow): LiveChat | null {
  if (row.chatStatus === null) {
    return null;
  }
  return {
    status: row.chatStatus,
    customerOnline: row.chatCustomerOnline,
    waitingSince: row.chatWaitingSince,
    customerTyping: row.chatCustomerTyping,
  };
}

function toMergedInto(row: SummaryRow): TicketRef | null {
  if (row.ticket.mergedIntoTicketId === null || row.mergedIntoNumber === null) {
    return null;
  }
  return { id: row.ticket.mergedIntoTicketId, number: row.mergedIntoNumber };
}

/**
 * An emailed ticket's customer wrote from the address, unless it was only in the email's
 * Reply-To, where a website form puts what its visitor typed. Any other channel needs the
 * code the widget emails.
 */
function isCustomerEmailConfirmed(row: SummaryRow): boolean {
  if (row.ticket.channel === "email") {
    return !row.ticket.customerFromReplyTo;
  }
  return row.visitorVerifiedEmail !== null && row.visitorVerifiedEmail.toLowerCase() === row.customerEmail.toLowerCase();
}

function toTicketSummary(row: SummaryRow): TicketSummary {
  const ticket = row.ticket;
  return {
    id: ticket.id,
    number: ticket.number,
    subject: ticket.subject,
    status: ticket.status,
    priority: ticket.priority,
    assignee: toAssignee(ticket),
    mailboxId: ticket.mailboxId,
    channel: ticket.channel,
    tagIds: JSON.parse(row.tagIdsJson) as Id[],
    customerId: ticket.customerId,
    customerName: row.customerName,
    preview: ticket.preview,
    lastMessageAt: ticket.lastMessageAt,
    createdAt: ticket.createdAt,
    unread: ticket.unread,
    messageCount: ticket.messageCount,
    chat: toLiveChat(ticket),
    snoozedUntil: ticket.snoozedUntil,
    mergedInto: toMergedInto(row),
    trashedAt: ticket.trashedAt,
    customerEmailConfirmed: isCustomerEmailConfirmed(row),
  };
}

/**
 * The query behind selectTicketSummaries, for a caller that orders or limits it (the
 * inbox's lists). Its rows become summaries through toTicketSummaries.
 */
export function ticketSummaryQuery(db: Db, workspaceId: Id, condition: SQL | undefined) {
  return db
    .select(summaryColumns)
    .from(tickets)
    .innerJoin(customers, eq(customers.id, tickets.customerId))
    .leftJoin(mergedInto, eq(mergedInto.id, tickets.mergedIntoTicketId))
    .leftJoin(widgetVisitors, eq(widgetVisitors.id, tickets.widgetVisitorId))
    .where(and(eq(tickets.workspaceId, workspaceId), condition))
    .$dynamic();
}

export function toTicketSummaries(rows: SummaryRow[]): TicketSummary[] {
  const summaries: TicketSummary[] = [];
  for (const row of rows) {
    summaries.push(toTicketSummary(row));
  }
  return summaries;
}

/** Summaries of the workspace's tickets that match `condition` (on the tickets table). */
export async function selectTicketSummaries(db: Db, workspaceId: Id, condition: SQL | undefined): Promise<TicketSummary[]> {
  const rows = await ticketSummaryQuery(db, workspaceId, condition);
  return toTicketSummaries(rows);
}

export async function getTicketSummary(db: Db, workspaceId: Id, ticketId: Id): Promise<TicketSummary> {
  const [summary] = await selectTicketSummaries(db, workspaceId, eq(tickets.id, ticketId));
  if (!summary) {
    throw notFound("ticket");
  }
  return summary;
}

// ---------- The thread ----------

type MessageRow = typeof messages.$inferSelect;
type AttachmentRow = typeof attachments.$inferSelect;

export function toAttachment(row: AttachmentRow): Attachment {
  return {
    id: row.id,
    fileName: row.fileName,
    sizeBytes: row.sizeBytes,
    contentType: row.contentType,
    width: row.width,
    height: row.height,
  };
}

function toEventTicket(row: MessageRow, eventTicketNumber: number | null): TicketRef | null {
  if (row.eventTicketId === null || eventTicketNumber === null) {
    return null;
  }
  return { id: row.eventTicketId, number: eventTicketNumber };
}

/** Whether the message is a customer's email whose original is kept (domain/original-email.ts). */
const hasOriginalEmail = sql<number>`EXISTS (
  SELECT 1 FROM email_messages AS original
   WHERE original.message_id = ${messages.id} AND original.direction = 'inbound' AND original.original_storage_key IS NOT NULL)`;

interface ThreadRow {
  message: MessageRow;
  eventTicketNumber: number | null;
  hasOriginalEmail: number;
}

function toMessage(threadRow: ThreadRow, files: Attachment[]): Message {
  const row = threadRow.message;
  let rating: Message["rating"] = null;
  if (row.ratingScore !== null) {
    rating = { score: row.ratingScore, comment: row.ratingComment ?? "" };
  }
  return {
    id: row.id,
    ticketId: row.ticketId,
    kind: row.kind,
    authorId: row.authorId,
    authorName: row.authorName,
    body: row.body,
    event: row.event,
    eventTicket: toEventTicket(row, threadRow.eventTicketNumber),
    eventDetail: row.eventDetail,
    createdAt: row.createdAt,
    attachments: files,
    rating,
    signature: row.signature,
    delivery: toDelivery(row),
    sentBy: row.senderEmail,
    hasOriginalEmail: threadRow.hasOriginalEmail === 1,
  };
}

function toDelivery(row: MessageRow): MessageDelivery | null {
  if (row.deliveryStatus === "failed") {
    return { status: "failed", problem: row.deliveryProblem ?? "" };
  }
  if (row.deliveryStatus === "sent") {
    return { status: "sent" };
  }
  return null;
}

/**
 * The files on the given tickets' messages, by message. `ticketIds` is one page of tickets,
 * kept under D1's 100 bound parameters by its callers (THREADS_PER_QUERY).
 */
async function attachmentsByMessage(db: Db, workspaceId: Id, ticketIds: Id[]): Promise<Map<Id, Attachment[]>> {
  const rows = await db
    .select({ attachment: attachments })
    .from(attachments)
    .innerJoin(messages, eq(messages.id, attachments.messageId))
    .where(and(eq(attachments.workspaceId, workspaceId), inArray(messages.ticketId, ticketIds)))
    .orderBy(asc(attachments.createdAt));
  const byMessage = new Map<Id, Attachment[]>();
  for (const { attachment } of rows) {
    if (attachment.messageId === null) {
      continue;
    }
    const files = byMessage.get(attachment.messageId) ?? [];
    files.push(toAttachment(attachment));
    byMessage.set(attachment.messageId, files);
  }
  return byMessage;
}

/** The most tickets selectThreads reads in one go, so its ids stay under D1's 100 bound parameters. */
export const THREADS_PER_QUERY = 50;

/** The threads of up to THREADS_PER_QUERY tickets, by ticket, each oldest first. */
async function selectThreads(db: Db, workspaceId: Id, ticketIds: Id[]): Promise<Map<Id, Message[]>> {
  if (ticketIds.length > THREADS_PER_QUERY) {
    throw new Error(`selectThreads reads at most ${THREADS_PER_QUERY} tickets at a time.`);
  }
  const threads = new Map<Id, Message[]>();
  if (ticketIds.length === 0) {
    return threads;
  }
  const rows = await db
    .select({ message: messages, eventTicketNumber: eventTicket.number, hasOriginalEmail })
    .from(messages)
    .leftJoin(eventTicket, eq(eventTicket.id, messages.eventTicketId))
    .where(and(eq(messages.workspaceId, workspaceId), inArray(messages.ticketId, ticketIds)))
    .orderBy(asc(messages.createdAt), asc(sql`${messages}.rowid`));
  const files = await attachmentsByMessage(db, workspaceId, ticketIds);
  for (const row of rows) {
    const thread = threads.get(row.message.ticketId) ?? [];
    thread.push(toMessage(row, files.get(row.message.id) ?? []));
    threads.set(row.message.ticketId, thread);
  }
  return threads;
}

/** The ticket's thread, oldest first. */
export async function selectThread(db: Db, workspaceId: Id, ticketId: Id): Promise<Message[]> {
  const threads = await selectThreads(db, workspaceId, [ticketId]);
  return threads.get(ticketId) ?? [];
}

/**
 * Up to `limit` (at most THREADS_PER_QUERY) tickets not in Trash, each with its whole
 * thread, in the order of their numbers after `afterNumber`. For the data export.
 */
export async function ticketPage(db: Db, workspaceId: Id, afterNumber: number, limit: number): Promise<Ticket[]> {
  const rows = await ticketSummaryQuery(db, workspaceId, and(isNull(tickets.trashedAt), gt(tickets.number, afterNumber)))
    .orderBy(asc(tickets.number))
    .limit(limit);
  const summaries = toTicketSummaries(rows);
  const ticketIds: Id[] = [];
  for (const summary of summaries) {
    ticketIds.push(summary.id);
  }
  const threads = await selectThreads(db, workspaceId, ticketIds);
  const page: Ticket[] = [];
  for (const summary of summaries) {
    page.push({ ...summary, messages: threads.get(summary.id) ?? [] });
  }
  return page;
}

export async function getFullTicket(db: Db, workspaceId: Id, ticketId: Id): Promise<Ticket> {
  const summary = await getTicketSummary(db, workspaceId, ticketId);
  const thread = await selectThread(db, workspaceId, ticketId);
  return { ...summary, messages: thread };
}
