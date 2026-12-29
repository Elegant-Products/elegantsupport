import { and, eq, type SQL } from "drizzle-orm";
import type { Id, NewMessageInput, ReplyDraft, ReplyDraftInput } from "../../shared/types";
import type { Db, Statement } from "../db/client";
import { replyDrafts } from "../db/schema";
import type { SignedInMember } from "../env";
import { isoTime } from "../lib/time";
import { getTicketSummary } from "./ticket-records";
import { checkNotMerged, checkNotTrashed } from "./tickets";

/** Unsent replies and notes: one per teammate on each ticket, seen only by them. Nothing here reaches the customer. */

function isOwnDraft(member: SignedInMember, ticketId: Id): SQL | undefined {
  return and(eq(replyDrafts.workspaceId, member.workspace.id), eq(replyDrafts.ticketId, ticketId), eq(replyDrafts.agentId, member.agent.id));
}

export async function getReplyDraft(db: Db, member: SignedInMember, ticketId: Id): Promise<ReplyDraft | null> {
  const [draft] = await db
    .select({ kind: replyDrafts.kind, body: replyDrafts.body, updatedAt: replyDrafts.updatedAt })
    .from(replyDrafts)
    .where(isOwnDraft(member, ticketId));
  return draft ?? null;
}

/** The tickets the teammate has a draft on, for the label in their ticket list. */
export async function listDraftTicketIds(db: Db, member: SignedInMember): Promise<Id[]> {
  const rows = await db
    .select({ ticketId: replyDrafts.ticketId })
    .from(replyDrafts)
    .where(and(eq(replyDrafts.workspaceId, member.workspace.id), eq(replyDrafts.agentId, member.agent.id)));
  return rows.map((row) => row.ticketId);
}

/** Replaces the teammate's draft on the ticket. An empty body removes it. */
export async function saveReplyDraft(db: Db, member: SignedInMember, ticketId: Id, input: ReplyDraftInput, now: Date): Promise<ReplyDraft | null> {
  const ticket = await getTicketSummary(db, member.workspace.id, ticketId);
  checkNotMerged(ticket);
  checkNotTrashed(ticket);
  if (input.body.trim() === "") {
    await db.delete(replyDrafts).where(isOwnDraft(member, ticketId));
    return null;
  }
  const draft: ReplyDraft = { kind: input.kind, body: input.body, updatedAt: isoTime(now) };
  await db
    .insert(replyDrafts)
    .values({ workspaceId: member.workspace.id, ticketId, agentId: member.agent.id, ...draft })
    .onConflictDoUpdate({ target: [replyDrafts.ticketId, replyDrafts.agentId], set: draft });
  return draft;
}

/** Sending a reply finishes the draft of a reply, and adding a note the draft of a note. */
export function removeSentDraft(db: Db, member: SignedInMember, ticketId: Id, kind: NewMessageInput["kind"]): Statement {
  return db.delete(replyDrafts).where(and(isOwnDraft(member, ticketId), eq(replyDrafts.kind, kind)));
}
