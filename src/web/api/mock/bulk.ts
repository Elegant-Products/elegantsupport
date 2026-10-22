import type { BulkTicketFailure, BulkTicketResult, Id, Ticket, TicketSummary } from "../../../shared/types";
import { ApiError, type BulkTicketChange } from "../client";
import { isFailing } from "./simulate";
import { findTicket, store } from "./store";
import { summarise } from "./tickets";
import { checkNotMerged, updateTicketFields } from "./ticket-update";
import { isTrashed, moveToTrash, restoreFromTrash } from "./trash";

/**
 * One change to many tickets, as the Worker will make it: each ticket changes
 * on its own, so one that can't take the change doesn't stop the rest.
 * ?fail=bulkPartial makes the first ticket of every bulk change fail, to see
 * how the list reports a partial failure.
 */

const PARTIAL_FAILURE_FLAG = "bulkPartial";

function checkTagUsable(tagId: Id): void {
  const tag = store.tags.find((candidate) => candidate.id === tagId);
  if (!tag || isTrashed(tag)) {
    throw new ApiError("That tag no longer exists. Pick another one.", 404);
  }
}

function checkNotTrashed(ticket: Ticket): void {
  if (isTrashed(ticket)) {
    throw new ApiError("It's in Trash. Restore it first.", 409);
  }
}

function addTag(ticket: Ticket, tagId: Id): void {
  checkNotMerged(ticket);
  if (!ticket.tagIds.includes(tagId)) {
    ticket.tagIds = [...ticket.tagIds, tagId];
  }
}

function removeTag(ticket: Ticket, tagId: Id): void {
  checkNotMerged(ticket);
  ticket.tagIds = ticket.tagIds.filter((id) => id !== tagId);
}

function applyChange(ticket: Ticket, change: BulkTicketChange): void {
  if (change.kind === "trash") {
    moveToTrash("conversation", ticket.id);
    return;
  }
  if (change.kind === "restore") {
    restoreFromTrash("conversation", ticket.id);
    return;
  }
  checkNotTrashed(ticket);
  switch (change.kind) {
    case "assign":
      updateTicketFields(ticket, { assignee: change.assignee });
      break;
    case "status":
      updateTicketFields(ticket, { status: change.status });
      break;
    case "priority":
      updateTicketFields(ticket, { priority: change.priority });
      break;
    case "addTag":
      addTag(ticket, change.tagId);
      break;
    case "removeTag":
      removeTag(ticket, change.tagId);
      break;
  }
}

function reasonFor(error: unknown): string {
  if (error instanceof ApiError) {
    return error.message;
  }
  return "Something went wrong with this ticket. Try again.";
}

function failsOnPurpose(index: number): boolean {
  return index === 0 && isFailing(PARTIAL_FAILURE_FLAG);
}

export function bulkUpdateTickets(ticketIds: Id[], change: BulkTicketChange): BulkTicketResult {
  if (change.kind === "addTag") {
    checkTagUsable(change.tagId);
  }
  const updated: TicketSummary[] = [];
  const failed: BulkTicketFailure[] = [];
  for (const [index, ticketId] of ticketIds.entries()) {
    try {
      if (failsOnPurpose(index)) {
        throw new ApiError("We couldn't save this one. Try again.", 503);
      }
      const ticket = findTicket(ticketId);
      applyChange(ticket, change);
      updated.push(summarise(ticket));
    } catch (error) {
      failed.push({ ticketId, reason: reasonFor(error) });
    }
  }
  return { updated, failed };
}
