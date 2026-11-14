import { and, eq, sql } from "drizzle-orm";
import type { Id, Message, Ticket, TicketSummary } from "../../shared/types";
import { firstLine } from "../../shared/message-preview";
import { runTogether, type Db, type Statement } from "../db/client";
import { messages, tickets } from "../db/schema";
import { publishLiveEvent } from "../hooks/realtime";
import type { SignedInMember } from "../env";
import { RequestError } from "../lib/errors";
import { getFullTicket, getTicketSummary, selectThread } from "./ticket-records";
import { statusColumns } from "./ticket-status";
import { addEvent } from "./thread";

/**
 * Merging one ticket into another: the source's messages move into the target in time
 * order, the source closes with a line saying where they went, and the target gets a
 * line saying what came in. It can't be undone.
 */

function isLiveChat(ticket: TicketSummary): boolean {
  return ticket.chat !== null && ticket.chat.status !== "ended";
}

function checkCanMerge(source: TicketSummary, target: TicketSummary): void {
  if (source.id === target.id) {
    throw new RequestError(400, "A ticket can't be merged into itself.");
  }
  if (source.customerId !== target.customerId) {
    throw new RequestError(400, "Only tickets from the same customer can be merged.");
  }
  if (source.trashedAt !== null || target.trashedAt !== null) {
    throw new RequestError(409, "One of these tickets is in Trash. Restore it first.");
  }
  if (source.mergedInto !== null || target.mergedInto !== null) {
    throw new RequestError(409, "One of these tickets was already merged into another.");
  }
  if (isLiveChat(source) || isLiveChat(target)) {
    throw new RequestError(409, "End the live chat before merging it.");
  }
}

/** The newest message the customer can see, of both threads together: it becomes the target's preview. */
function newestVisibleMessage(threads: Message[]): Message | null {
  let newest: Message | null = null;
  for (const message of threads) {
    const visible = message.kind === "customer" || message.kind === "reply";
    if (visible && (newest === null || message.createdAt >= newest.createdAt)) {
      newest = message;
    }
  }
  return newest;
}

function ratingEventOf(thread: Message[]): Message | null {
  for (const message of thread) {
    if (message.event === "rated") {
      return message;
    }
  }
  return null;
}

/**
 * A ticket holds one rating (the messages_one_rating index). When both tickets were
 * rated, the merged thread keeps the newer one, the one shared/satisfaction.ts reads,
 * and this is the older one to drop before the messages move.
 */
function ratingToDrop(sourceThread: Message[], targetThread: Message[]): Message | null {
  const sourceRating = ratingEventOf(sourceThread);
  const targetRating = ratingEventOf(targetThread);
  if (sourceRating === null || targetRating === null) {
    return null;
  }
  if (sourceRating.createdAt > targetRating.createdAt) {
    return targetRating;
  }
  return sourceRating;
}

/** Recounts the thread once its messages have moved. */
function recount(db: Db, workspaceId: Id, ticketId: Id): Statement {
  return db
    .update(tickets)
    .set({ messageCount: sql`(SELECT COUNT(*) FROM ${messages} WHERE ${messages.ticketId} = ${ticketId})` })
    .where(and(eq(tickets.workspaceId, workspaceId), eq(tickets.id, ticketId)));
}

export async function mergeTicket(env: Env, db: Db, member: SignedInMember, sourceId: Id, targetId: Id, now: Date): Promise<Ticket> {
  const workspaceId = member.workspace.id;
  const source = await getTicketSummary(db, workspaceId, sourceId);
  const target = await getTicketSummary(db, workspaceId, targetId);
  checkCanMerge(source, target);
  const sourceThread = await selectThread(db, workspaceId, sourceId);
  const targetThread = await selectThread(db, workspaceId, targetId);
  const newest = newestVisibleMessage([...targetThread, ...sourceThread]);

  const targetColumns: Partial<typeof tickets.$inferInsert> = { unread: target.unread || source.unread };
  if (newest !== null) {
    targetColumns.preview = firstLine(newest.body);
    targetColumns.lastMessageAt = newest.createdAt;
  }
  const author = { authorId: member.agent.id, authorName: member.agent.name };
  const statements: Statement[] = [];
  const olderRating = ratingToDrop(sourceThread, targetThread);
  if (olderRating !== null) {
    statements.push(db.delete(messages).where(and(eq(messages.workspaceId, workspaceId), eq(messages.id, olderRating.id))));
  }
  statements.push(
    db
      .update(messages)
      .set({ ticketId: targetId })
      .where(and(eq(messages.workspaceId, workspaceId), eq(messages.ticketId, sourceId))),
    ...addEvent(db, workspaceId, { ticketId: targetId, event: "mergedFrom", eventTicketId: sourceId, ...author }, now),
    ...addEvent(db, workspaceId, { ticketId: sourceId, event: "mergedInto", eventTicketId: targetId, ...author }, now),
    db
      .update(tickets)
      .set(targetColumns)
      .where(and(eq(tickets.workspaceId, workspaceId), eq(tickets.id, targetId))),
    db
      .update(tickets)
      .set({ ...statusColumns("closed", now), snoozedUntil: null, mergedIntoTicketId: targetId })
      .where(and(eq(tickets.workspaceId, workspaceId), eq(tickets.id, sourceId))),
    recount(db, workspaceId, targetId),
    recount(db, workspaceId, sourceId),
  );
  await runTogether(db, statements);

  await publishLiveEvent(env, workspaceId, { type: "ticket_changed", ticketId: sourceId });
  await publishLiveEvent(env, workspaceId, { type: "ticket_changed", ticketId: targetId });
  return getFullTicket(db, workspaceId, targetId);
}
