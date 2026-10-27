import { and, asc, eq, type SQL, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/sqlite-core";
import type { Assignee, Attachment, Id, LiveChat, Message, MessageDelivery, Ticket, TicketRef, TicketSummary } from "../../shared/types";
import type { Db } from "../db/client";
import { attachments, customers, messages, tickets } from "../db/schema";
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
  mergedIntoNumber: mergedInto.number,
  tagIdsJson: visibleTagIdsJson,
};

type TicketRow = typeof tickets.$inferSelect;

interface SummaryRow {
  ticket: TicketRow;
  customerName: string;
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

function toMessage(row: MessageRow, eventTicketNumber: number | null, files: Attachment[]): Message {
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
    eventTicket: toEventTicket(row, eventTicketNumber),
    eventDetail: row.eventDetail,
    createdAt: row.createdAt,
    attachments: files,
    rating,
    signature: row.signature,
    delivery: toDelivery(row),
    sentBy: row.senderEmail,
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

async function attachmentsByMessage(db: Db, workspaceId: Id, ticketId: Id): Promise<Map<Id, Attachment[]>> {
  const rows = await db
    .select({ attachment: attachments })
    .from(attachments)
    .innerJoin(messages, eq(messages.id, attachments.messageId))
    .where(and(eq(attachments.workspaceId, workspaceId), eq(messages.ticketId, ticketId)))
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

/** The ticket's thread, oldest first. */
export async function selectThread(db: Db, workspaceId: Id, ticketId: Id): Promise<Message[]> {
  const rows = await db
    .select({ message: messages, eventTicketNumber: eventTicket.number })
    .from(messages)
    .leftJoin(eventTicket, eq(eventTicket.id, messages.eventTicketId))
    .where(and(eq(messages.workspaceId, workspaceId), eq(messages.ticketId, ticketId)))
    .orderBy(asc(messages.createdAt), asc(sql`${messages}.rowid`));
  const files = await attachmentsByMessage(db, workspaceId, ticketId);
  const thread: Message[] = [];
  for (const row of rows) {
    thread.push(toMessage(row.message, row.eventTicketNumber, files.get(row.message.id) ?? []));
  }
  return thread;
}

export async function getFullTicket(db: Db, workspaceId: Id, ticketId: Id): Promise<Ticket> {
  const summary = await getTicketSummary(db, workspaceId, ticketId);
  const thread = await selectThread(db, workspaceId, ticketId);
  return { ...summary, messages: thread };
}
