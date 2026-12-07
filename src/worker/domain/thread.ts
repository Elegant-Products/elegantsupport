import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import type { SQLiteUpdateSetSource } from "drizzle-orm/sqlite-core";
import { messagePreview } from "../../shared/message-preview";
import type { ConversationEvent, Id, SatisfactionScore } from "../../shared/types";
import { chunkIds, selectByIds, type Db, type Statement } from "../db/client";
import { attachments, messages, tickets } from "../db/schema";
import { RequestError } from "../lib/errors";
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
  /** The other ticket a merge event points to. */
  eventTicketId?: Id;
  /** The event's own words, like the assignee's first name for "assignedByRule". */
  detail?: string;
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
    eventTicketId: input.eventTicketId ?? null,
    eventDetail: input.detail ?? null,
    ratingScore: null,
    ratingComment: null,
    signature: null,
    createdAt: isoTime(now),
  });
  const countIt = db
    .update(tickets)
    .set({ messageCount: sql`${tickets.messageCount} + 1` })
    .where(and(eq(tickets.workspaceId, workspaceId), eq(tickets.id, input.ticketId)));
  return [insertEvent, countIt];
}

/** A file uploaded for a message that hasn't been sent yet. */
export interface UploadedFile {
  id: Id;
  fileName: string;
  sizeBytes: number;
}

/**
 * The files about to go with a message: uploaded to this workspace and not sent with
 * another message yet. The mock's wording when one isn't.
 */
export async function findUploadedFiles(db: Db, workspaceId: Id, attachmentIds: Id[]): Promise<UploadedFile[]> {
  if (attachmentIds.length === 0) {
    return [];
  }
  const found = await selectByIds(attachmentIds, (chunk) =>
    db
      .select({ id: attachments.id, fileName: attachments.fileName, sizeBytes: attachments.sizeBytes })
      .from(attachments)
      .where(and(eq(attachments.workspaceId, workspaceId), inArray(attachments.id, chunk), isNull(attachments.messageId))),
  );
  const byId = new Map<Id, UploadedFile>();
  for (const file of found) {
    byId.set(file.id, file);
  }
  const files: UploadedFile[] = [];
  for (const attachmentId of new Set(attachmentIds)) {
    const file = byId.get(attachmentId);
    if (!file) {
      throw new RequestError(400, "One of the files didn't finish uploading. Remove it and attach it again.");
    }
    files.push(file);
  }
  return files;
}

export interface NewThreadMessage {
  ticketId: Id;
  kind: "reply" | "note" | "customer";
  authorId: Id;
  authorName: string;
  body: string;
  /** The filled-in signature an email reply carries; null for everything else. */
  signature: string | null;
  /** A customer email's sender when that isn't the ticket's customer (customer-messages.ts); null for everything else. */
  senderEmail: string | null;
  files: UploadedFile[];
}

function fileNamesOf(files: UploadedFile[]): string[] {
  const names: string[] = [];
  for (const file of files) {
    names.push(file.fileName);
  }
  return names;
}

/**
 * A reply, note or customer message, with its files. Replies and customer messages
 * become the ticket's preview and move it up the list; a message that is only files
 * previews as their names. Notes leave both alone.
 */
export function addThreadMessage(db: Db, workspaceId: Id, input: NewThreadMessage, now: Date): { messageId: Id; statements: Statement[] } {
  const messageId = newId("msg");
  const at = isoTime(now);
  const statements: Statement[] = [
    db.insert(messages).values({
      id: messageId,
      workspaceId,
      ticketId: input.ticketId,
      kind: input.kind,
      authorId: input.authorId,
      authorName: input.authorName,
      body: input.body,
      event: null,
      eventTicketId: null,
      eventDetail: null,
      ratingScore: null,
      ratingComment: null,
      signature: input.signature,
      senderEmail: input.senderEmail,
      createdAt: at,
    }),
  ];

  const ticketColumns: SQLiteUpdateSetSource<typeof tickets> = { messageCount: sql`${tickets.messageCount} + 1` };
  if (input.kind !== "note") {
    ticketColumns.preview = messagePreview(input.body, fileNamesOf(input.files));
    ticketColumns.lastMessageAt = at;
  }
  statements.push(
    db
      .update(tickets)
      .set(ticketColumns)
      .where(and(eq(tickets.workspaceId, workspaceId), eq(tickets.id, input.ticketId))),
  );

  if (input.files.length > 0) {
    const fileIds: Id[] = [];
    for (const file of input.files) {
      fileIds.push(file.id);
    }
    for (const chunk of chunkIds(fileIds)) {
      statements.push(
        db
          .update(attachments)
          .set({ messageId })
          .where(and(eq(attachments.workspaceId, workspaceId), inArray(attachments.id, chunk))),
      );
    }
  }
  return { messageId, statements };
}

// ---------- Ratings ----------

export interface NewRating {
  ticketId: Id;
  customerId: Id;
  customerName: string;
  score: SatisfactionScore;
  /** Empty when there is none. */
  comment: string;
}

/**
 * The customer's rating, as a "rated" event in the thread (shared/satisfaction.ts reads
 * it from there). A ticket takes one: the unique index messages_one_rating turns a
 * second insert, even one sent at the same moment, into a no-op, and the message count
 * only goes up when the event was added. Returns the event's id, to check it landed.
 */
export function addRatingEvent(db: Db, workspaceId: Id, input: NewRating, now: Date): { messageId: Id; statements: Statement[] } {
  const messageId = newId("msg");
  const insertEvent = db
    .insert(messages)
    .values({
      id: messageId,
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
    })
    .onConflictDoNothing();
  const eventWasAdded = sql`EXISTS (SELECT 1 FROM ${messages} WHERE ${messages.id} = ${messageId})`;
  const countIt = db
    .update(tickets)
    .set({ messageCount: sql`${tickets.messageCount} + 1` })
    .where(and(eq(tickets.workspaceId, workspaceId), eq(tickets.id, input.ticketId), eventWasAdded));
  return { messageId, statements: [insertEvent, countIt] };
}
