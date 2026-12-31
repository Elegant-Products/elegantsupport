import type { InfiniteData, QueryClient, QueryKey } from "@tanstack/react-query";
import type { BulkTicketChange, Id, TicketFilter, TicketPatch, TicketSummary } from "../../shared/types";
import { isInView } from "../../shared/inbox-views";
import type { ListPage } from "../../shared/pages";

/**
 * How a change to one ticket or many shows in the loaded ticket lists before
 * the server answers: changed tickets update, and leave any list whose view
 * they no longer belong in. useUpdateTicket and useBulkUpdateTickets
 * (queries.ts) put the lists back if the change fails.
 */

const LIST_PREFIX: QueryKey = ["tickets", "list"];

/** A loaded ticket list as the cache holds it: the pages fetched so far. */
type CachedList = InfiniteData<ListPage<TicketSummary>>;

/** Every loaded ticket list as it was, to put back. */
export type ListSnapshot = Array<[QueryKey, CachedList | undefined]>;

function withTag(tagIds: Id[], tagId: Id): Id[] {
  if (tagIds.includes(tagId)) {
    return tagIds;
  }
  return [...tagIds, tagId];
}

/** The ticket as the server will return it after the patch (worker/domain/tickets.ts → changeTicket). Works on a summary or a whole ticket. */
export function withPatch<AnyTicket extends TicketSummary>(ticket: AnyTicket, patch: TicketPatch): AnyTicket {
  // askForRating is about the close, not something the ticket keeps.
  const { askForRating: _askForRating, ...properties } = patch;
  const patched = { ...ticket, ...properties };
  if (patch.status === "closed") {
    // A closed ticket has nothing to come back for, so its snooze ends, and so does its live chat.
    patched.snoozedUntil = null;
    if (ticket.chat) {
      patched.chat = { ...ticket.chat, status: "ended", waitingSince: null, customerOnline: false, customerTyping: false };
    }
  }
  return patched;
}

/** The ticket as the server will return it after the bulk change. */
export function withChange(ticket: TicketSummary, change: BulkTicketChange): TicketSummary {
  switch (change.kind) {
    case "assign":
      return withPatch(ticket, { assignee: change.assignee });
    case "status":
      return withPatch(ticket, { status: change.status });
    case "priority":
      return withPatch(ticket, { priority: change.priority });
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

/** Works out how one changed ticket will look. */
type ChangeTicket = (ticket: TicketSummary) => TicketSummary;

function belongsInList(ticket: TicketSummary, filter: TicketFilter, currentAgentId: Id): boolean {
  return ticket.trashedAt === null && isInView(ticket, filter.view, currentAgentId);
}

/** One page's tickets with the change shown: changed tickets update, and those that left the view go. */
function changedTickets(tickets: TicketSummary[], filter: TicketFilter, ticketIds: Set<Id>, changeTicket: ChangeTicket, currentAgentId: Id): TicketSummary[] {
  const shown: TicketSummary[] = [];
  for (const ticket of tickets) {
    if (!ticketIds.has(ticket.id)) {
      shown.push(ticket);
      continue;
    }
    const changed = changeTicket(ticket);
    if (belongsInList(changed, filter, currentAgentId)) {
      shown.push(changed);
    }
  }
  return shown;
}

/** Every loaded page with the change shown. The view's total drops by the tickets that left it. */
function changedList(list: CachedList, filter: TicketFilter, ticketIds: Set<Id>, changeTicket: ChangeTicket, currentAgentId: Id): CachedList {
  const changedItems: TicketSummary[][] = [];
  let removed = 0;
  for (const page of list.pages) {
    const items = changedTickets(page.items, filter, ticketIds, changeTicket, currentAgentId);
    removed += page.items.length - items.length;
    changedItems.push(items);
  }
  const pages: Array<ListPage<TicketSummary>> = [];
  for (let index = 0; index < list.pages.length; index += 1) {
    pages.push({ items: changedItems[index], total: list.pages[index].total - removed });
  }
  return { pages, pageParams: list.pageParams };
}

export function snapshotLists(queryClient: QueryClient): ListSnapshot {
  return queryClient.getQueriesData<CachedList>({ queryKey: LIST_PREFIX });
}

/** Shows the change to these tickets in every loaded list. */
export function showChangeInLists(queryClient: QueryClient, ticketIds: Set<Id>, changeTicket: ChangeTicket, currentAgentId: Id): void {
  for (const [queryKey, list] of snapshotLists(queryClient)) {
    if (!list) {
      continue;
    }
    const filter = queryKey[2] as TicketFilter;
    queryClient.setQueryData(queryKey, changedList(list, filter, ticketIds, changeTicket, currentAgentId));
  }
}

export function putBackLists(queryClient: QueryClient, snapshot: ListSnapshot): void {
  for (const [queryKey, list] of snapshot) {
    queryClient.setQueryData(queryKey, list);
  }
}
