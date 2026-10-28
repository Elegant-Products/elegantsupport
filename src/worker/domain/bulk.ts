import { and, eq, isNull } from "drizzle-orm";
import type { BulkTicketChange, BulkTicketFailure, BulkTicketResult, Id, TicketPatch, TicketSummary } from "../../shared/types";
import type { Db } from "../db/client";
import { tags } from "../db/schema";
import type { SignedInMember } from "../env";
import { RequestError } from "../lib/errors";
import { agentChanger } from "./ticket-effects";
import { getTicketSummary } from "./ticket-records";
import { changeTicket, checkNotTrashed } from "./tickets";
import { checkTrashPermission, moveToTrash, restoreFromTrash } from "./trash";
import { trashKinds } from "./trash-kinds";

/**
 * One change to many tickets. Each ticket changes on its own, through the same path
 * as changing one ticket, so one that can't take the change doesn't stop the rest:
 * it is listed in `failed` with the reason.
 */

async function checkTagUsable(db: Db, workspaceId: Id, tagId: Id): Promise<void> {
  const tag = await db.query.tags.findFirst({ where: and(eq(tags.workspaceId, workspaceId), eq(tags.id, tagId), isNull(tags.trashedAt)) });
  if (!tag) {
    throw new RequestError(404, "That tag no longer exists. Pick another one.");
  }
}

function withoutTag(tagIds: Id[], tagId: Id): Id[] {
  const kept: Id[] = [];
  for (const id of tagIds) {
    if (id !== tagId) {
      kept.push(id);
    }
  }
  return kept;
}

/** The single-ticket change that makes the bulk change on this ticket. Tags are added to or removed from its visible ones. */
function patchFor(ticket: TicketSummary, change: Exclude<BulkTicketChange, { kind: "trash" } | { kind: "restore" }>): TicketPatch {
  switch (change.kind) {
    case "assign":
      return { assignee: change.assignee };
    case "status":
      return { status: change.status };
    case "priority":
      return { priority: change.priority };
    case "addTag":
      return { tagIds: [...ticket.tagIds, change.tagId] };
    case "removeTag":
      return { tagIds: withoutTag(ticket.tagIds, change.tagId) };
  }
}

async function applyChange(env: Env, db: Db, member: SignedInMember, ticketId: Id, change: BulkTicketChange, now: Date): Promise<TicketSummary> {
  const workspaceId = member.workspace.id;
  if (change.kind === "trash") {
    await moveToTrash(env, db, member, trashKinds.conversation, ticketId, now);
    return getTicketSummary(db, workspaceId, ticketId);
  }
  if (change.kind === "restore") {
    await restoreFromTrash(env, db, member, trashKinds.conversation, ticketId, now);
    return getTicketSummary(db, workspaceId, ticketId);
  }
  const ticket = await getTicketSummary(db, workspaceId, ticketId);
  checkNotTrashed(ticket);
  return changeTicket(env, db, agentChanger(member), ticketId, patchFor(ticket, change), now);
}

function reasonFor(error: unknown): string {
  if (error instanceof RequestError) {
    return error.message;
  }
  console.error("Elegant Support bulk change failed for one ticket", error);
  return "Something went wrong with this ticket. Try again.";
}

export async function bulkUpdateTickets(
  env: Env,
  db: Db,
  member: SignedInMember,
  ticketIds: Id[],
  change: BulkTicketChange,
  now: Date,
): Promise<BulkTicketResult> {
  if (change.kind === "trash" || change.kind === "restore") {
    checkTrashPermission(member, trashKinds.conversation);
  }
  if (change.kind === "addTag") {
    await checkTagUsable(db, member.workspace.id, change.tagId);
  }
  const updated: TicketSummary[] = [];
  const failed: BulkTicketFailure[] = [];
  for (const ticketId of ticketIds) {
    try {
      updated.push(await applyChange(env, db, member, ticketId, change, now));
    } catch (error) {
      failed.push({ ticketId, reason: reasonFor(error) });
    }
  }
  return { updated, failed };
}
