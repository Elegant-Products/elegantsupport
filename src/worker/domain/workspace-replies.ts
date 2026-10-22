import { and, eq, sql } from "drizzle-orm";
import type { Id } from "../../shared/types";
import type { Db, Statement } from "../db/client";
import { messages, tickets } from "../db/schema";
import { newId } from "../lib/ids";
import { isoTime } from "../lib/time";

/**
 * Replies the workspace sends by itself, signed with the workspace's name: a rule's
 * saved reply and the out-of-hours reply. Like thread.ts, this returns statements so
 * the caller lands the reply with its other changes, plus the new message's id for
 * sendReplyEmail once they have landed.
 */

const PREVIEW_LENGTH = 140;

/** The ticket list's preview: the reply's first line that has words, cut at 140 characters. */
function previewOf(body: string): string {
  let line = "";
  for (const candidate of body.split("\n")) {
    if (candidate.trim() !== "") {
      line = candidate;
      break;
    }
  }
  if (line.length > PREVIEW_LENGTH) {
    return `${line.slice(0, PREVIEW_LENGTH)}…`;
  }
  return line;
}

export interface WorkspaceReply {
  ticketId: Id;
  /** A rule's id, or "automation" for the out-of-hours reply. */
  authorId: Id;
  /** The workspace's name. */
  authorName: string;
  body: string;
}

export interface AddedReply {
  messageId: Id;
  statements: Statement[];
}

export function addWorkspaceReply(db: Db, workspaceId: Id, reply: WorkspaceReply, now: Date): AddedReply {
  const messageId = newId("msg");
  const insertReply = db.insert(messages).values({
    id: messageId,
    workspaceId,
    ticketId: reply.ticketId,
    kind: "reply",
    authorId: reply.authorId,
    authorName: reply.authorName,
    body: reply.body,
    event: null,
    eventTicketId: null,
    eventDetail: null,
    ratingScore: null,
    ratingComment: null,
    signature: null,
    createdAt: isoTime(now),
  });
  const updateTicket = db
    .update(tickets)
    .set({ preview: previewOf(reply.body), lastMessageAt: isoTime(now), messageCount: sql`${tickets.messageCount} + 1` })
    .where(and(eq(tickets.workspaceId, workspaceId), eq(tickets.id, reply.ticketId)));
  return { messageId, statements: [insertReply, updateTicket] };
}
