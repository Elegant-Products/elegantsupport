import type { QueryClient, QueryKey } from "@tanstack/react-query";
import type { Id, TicketFilter, TicketSummary } from "../../shared/types";
import { isInView } from "../../shared/inbox-views";
import type { BulkTicketChange } from "./client";

/**
 * How a bulk change shows in the loaded ticket lists before the server
 * answers: changed tickets update, and leave any list whose view they no
 * longer belong in. useBulkUpdateTickets (queries.ts) puts the lists back if
 * the change fails.
 */

const LIST_PREFIX: QueryKey = ["tickets", "list"];

/** Every loaded ticket list as it was, to put back. */
export type ListSnapshot = Array<[QueryKey, TicketSummary[] | undefined]>;

function withTag(tagIds: Id[], tagId: Id): Id[] {
  if (tagIds.includes(tagId)) {
    return tagIds;
  }
  return [...tagIds, tagId];
}

/** The ticket as the server will return it after the change. */
export function withChange(ticket: TicketSummary, change: BulkTicketChange): TicketSummary {
  switch (change.kind) {
    case "assign":
      return { ...ticket, assignee: change.assignee };
    case "status": {
      // A closed ticket has nothing to come back for, so its snooze ends.
      let snoozedUntil = ticket.snoozedUntil;
      if (change.status === "closed") {
        snoozedUntil = null;
      }
      return { ...ticket, status: change.status, snoozedUntil };
    }
    case "priority":
      return { ...ticket, priority: change.priority };
    case "addTag":
      return { ...ticket, tagIds: withTag(ticket.tagIds, change.tagId) };
    case "removeTag":
      return { ...ticket, tagIds: ticket.tagIds.filter((id) => id !== change.tagId) };
    case "trash":
      return { ...ticket, trashedAt: new Date().toISOString() };
    case "restore":
      return { ...ticket, trashedAt: null };
  }
}

function belongsInList(ticket: TicketSummary, filter: TicketFilter, currentAgentId: Id): boolean {
  return ticket.trashedAt === null && isInView(ticket, filter.view, currentAgentId);
}

function changedList(tickets: TicketSummary[], filter: TicketFilter, ticketIds: Set<Id>, change: BulkTicketChange, currentAgentId: Id): TicketSummary[] {
  const shown: TicketSummary[] = [];
  for (const ticket of tickets) {
    if (!ticketIds.has(ticket.id)) {
      shown.push(ticket);
      continue;
    }
    const changed = withChange(ticket, change);
    if (belongsInList(changed, filter, currentAgentId)) {
      shown.push(changed);
    }
  }
  return shown;
}

export function snapshotLists(queryClient: QueryClient): ListSnapshot {
  return queryClient.getQueriesData<TicketSummary[]>({ queryKey: LIST_PREFIX });
}

/** Shows the change to these tickets in every loaded list. */
export function showChangeInLists(queryClient: QueryClient, ticketIds: Set<Id>, change: BulkTicketChange, currentAgentId: Id): void {
  for (const [queryKey, tickets] of snapshotLists(queryClient)) {
    if (!tickets) {
      continue;
    }
    const filter = queryKey[2] as TicketFilter;
    queryClient.setQueryData(queryKey, changedList(tickets, filter, ticketIds, change, currentAgentId));
  }
}

export function putBackLists(queryClient: QueryClient, snapshot: ListSnapshot): void {
  for (const [queryKey, tickets] of snapshot) {
    queryClient.setQueryData(queryKey, tickets);
  }
}
