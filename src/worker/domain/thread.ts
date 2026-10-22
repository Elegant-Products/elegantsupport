import { and, eq, sql } from "drizzle-orm";
import type { ConversationEvent, Id, SatisfactionScore } from "../../shared/types";
import type { Db, Statement } from "../db/client";
import { messages, tickets } from "../db/schema";
import { newId } from "../lib/ids";
import { isoTime } from "../lib/time";

/**
 * Adding to a ticket's thread. These return statements rather than running them, so
 * the caller lands the message and the ticket's own change in one batch.
 */

export interface NewEvent {
  ticketId: Id;
  event: ConversationEvent;
  /** Who did it; both may be empty, as for a snooze running out. */
  authorId: Id;
  authorName: string;
}

/** A line about the conversation itself, like "Sara Malik ended the chat". Events never become the ticket's preview. */
export function addEvent(db: Db, workspaceId: Id, input: NewEvent, now: Date): Statement[] {
  const insertEvent = db.insert(messages).values({
    id: newId("msg"),
    workspaceId,
    ticketId: input.ticketId,
    kind: "event",
    authorId: input.authorId,
    authorName: input.authorName,
    body: "",
    event: input.event,
    eventTicketId: null,
    eventDetail: null,
    ratingScore: null,
    ratingComment: null,
    signature: null,
    createdAt: isoTime(now),
  });
  return [insertEvent, countMessage(db, workspaceId, input.ticketId)];
}

function countMessage(db: Db, workspaceId: Id, ticketId: Id): Statement {
  return db
    .update(tickets)
    .set({ messageCount: sql`${tickets.messageCount} + 1` })
    .where(and(eq(tickets.workspaceId, workspaceId), eq(tickets.id, ticketId)));
}

export interface NewRating {
  ticketId: Id;
  customerId: Id;
  customerName: string;
  score: SatisfactionScore;
  /** Empty when there is none. */
  comment: string;
}

/** The customer's rating, as a "rated" event in the thread (shared/satisfaction.ts reads it from there). */
export function addRatingEvent(db: Db, workspaceId: Id, input: NewRating, now: Date): Statement[] {
  const insertEvent = db.insert(messages).values({
    id: newId("msg"),
    workspaceId,
    ticketId: input.ticketId,
    kind: "event",
    authorId: input.customerId,
    authorName: input.customerName,
    body: "",
    event: "rated",
    eventTicketId: null,
    eventDetail: null,
    ratingScore: input.score,
    ratingComment: input.comment,
    signature: null,
    createdAt: isoTime(now),
  });
  return [insertEvent, countMessage(db, workspaceId, input.ticketId)];
}

// ---------- Customer messages (added by the realtime area for widget chats) ----------

const PREVIEW_LENGTH = 140;

/** The first line with any text in it, cut at 140 characters; the ticket list shows it as the preview. */
export function firstLine(body: string): string {
  for (const line of body.split("\n")) {
    if (line.trim() === "") {
      continue;
    }
    if (line.length > PREVIEW_LENGTH) {
      return `${line.slice(0, PREVIEW_LENGTH)}…`;
    }
    return line;
  }
  return "";
}

export interface NewCustomerMessage {
  ticketId: Id;
  customerId: Id;
  customerName: string;
  body: string;
}

/** A message from the ticket's customer. It becomes the preview, marks the ticket unread and stops the customer's typing indicator. */
export function addCustomerMessage(db: Db, workspaceId: Id, input: NewCustomerMessage, now: Date): Statement[] {
  const createdAt = isoTime(now);
  const insertMessage = db.insert(messages).values({
    id: newId("msg"),
    workspaceId,
    ticketId: input.ticketId,
    kind: "customer",
    authorId: input.customerId,
    authorName: input.customerName,
    body: input.body,
    event: null,
    eventTicketId: null,
    eventDetail: null,
    ratingScore: null,
    ratingComment: null,
    signature: null,
    createdAt,
  });
  const updateTicket = db
    .update(tickets)
    .set({
      preview: firstLine(input.body),
      lastMessageAt: createdAt,
      unread: true,
      chatCustomerTyping: false,
    })
    .where(and(eq(tickets.workspaceId, workspaceId), eq(tickets.id, input.ticketId)));
  return [insertMessage, updateTicket, countMessage(db, workspaceId, input.ticketId)];
}
