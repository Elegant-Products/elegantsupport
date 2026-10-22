import type { Id, Ticket, TicketSummary } from "../../../shared/types";
import type { TicketPatch } from "../client";
import { store } from "./store";
import { isTrashed } from "./trash";

/**
 * How the mock hands tickets out. A tag in Trash stays linked to its tickets
 * but isn't shown on them, so it comes back on every ticket when it is restored.
 */

function isTrashedTag(tagId: Id): boolean {
  const tag = store.tags.find((candidate) => candidate.id === tagId);
  return tag !== undefined && isTrashed(tag);
}

/** The ticket as the API returns it, without its links to tags in Trash. */
export function presentTicket(ticket: Ticket): Ticket {
  const tagIds: Id[] = [];
  for (const tagId of ticket.tagIds) {
    if (!isTrashedTag(tagId)) {
      tagIds.push(tagId);
    }
  }
  return { ...ticket, tagIds };
}

/** The ticket without its messages, for lists. */
export function summarise(ticket: Ticket): TicketSummary {
  const { messages, ...summary } = presentTicket(ticket);
  void messages;
  return summary;
}

/** Applies a change. New tags replace the visible ones; links to tags in Trash are kept. */
export function applyTicketPatch(ticket: Ticket, patch: TicketPatch): void {
  const { tagIds, ...rest } = patch;
  Object.assign(ticket, rest);
  if (tagIds) {
    const trashedTagIds = ticket.tagIds.filter(isTrashedTag);
    ticket.tagIds = [...tagIds, ...trashedTagIds];
  }
}
