import { and, eq, sql } from "drizzle-orm";
import type { ConversationEvent, Id, SatisfactionRating } from "../../shared/types";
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
  /** The event's own words, like the assignee's first name for "assignedByRule". */
  detail?: string;
  /** For "rated": the score and comment. */
  rating?: SatisfactionRating;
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
    eventDetail: input.detail ?? null,
    ratingScore: input.rating?.score ?? null,
    ratingComment: input.rating?.comment ?? null,
    signature: null,
    createdAt: isoTime(now),
  });
  const countIt = db
    .update(tickets)
    .set({ messageCount: sql`${tickets.messageCount} + 1` })
    .where(and(eq(tickets.workspaceId, workspaceId), eq(tickets.id, input.ticketId)));
  return [insertEvent, countIt];
}
