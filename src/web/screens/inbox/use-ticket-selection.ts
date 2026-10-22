import { useState } from "react";
import type { Id, TicketFilter, TicketSummary } from "../../../shared/types";
import type { SelectionState } from "../../components/toggles";

/**
 * Which tickets in the list are selected for a bulk action. A selection
 * belongs to one view and its filters: changing either starts afresh. Ids
 * that have left the list (closed, trashed, merged) simply stop counting.
 */

interface SelectionStore {
  filterKey: string;
  ids: Set<Id>;
  /** The last ticket ticked without Shift: a Shift-click selects from here. */
  anchorId: Id | null;
}

function emptyStore(filterKey: string): SelectionStore {
  return { filterKey, ids: new Set(), anchorId: null };
}

function idsBetween(tickets: TicketSummary[], fromId: Id, toId: Id): Id[] {
  const fromIndex = tickets.findIndex((ticket) => ticket.id === fromId);
  const toIndex = tickets.findIndex((ticket) => ticket.id === toId);
  const start = Math.min(fromIndex, toIndex);
  const end = Math.max(fromIndex, toIndex);
  const ids: Id[] = [];
  for (let index = start; index <= end; index += 1) {
    ids.push(tickets[index].id);
  }
  return ids;
}

export function useTicketSelection(filter: TicketFilter, tickets: TicketSummary[]) {
  const filterKey = JSON.stringify(filter);
  const [stored, setStored] = useState<SelectionStore>(() => emptyStore(filterKey));
  let store = stored;
  if (stored.filterKey !== filterKey) {
    store = emptyStore(filterKey);
  }

  const selected: TicketSummary[] = [];
  for (const ticket of tickets) {
    if (store.ids.has(ticket.id)) {
      selected.push(ticket);
    }
  }

  function save(ids: Set<Id>, anchorId: Id | null) {
    setStored({ filterKey, ids, anchorId });
  }

  function isSelected(ticketId: Id): boolean {
    return store.ids.has(ticketId);
  }

  function anchorInList(): Id | null {
    const anchorId = store.anchorId;
    if (anchorId !== null && tickets.some((ticket) => ticket.id === anchorId)) {
      return anchorId;
    }
    return null;
  }

  /** Ticks or unticks one ticket. With Shift, every ticket from the anchor to this one follows it. */
  function toggle(ticketId: Id, shiftKey: boolean) {
    const ids = new Set(store.ids);
    const select = !ids.has(ticketId);
    const anchorId = anchorInList();
    if (shiftKey && anchorId !== null) {
      for (const id of idsBetween(tickets, anchorId, ticketId)) {
        if (select) {
          ids.add(id);
        } else {
          ids.delete(id);
        }
      }
      save(ids, anchorId);
      return;
    }
    if (select) {
      ids.add(ticketId);
    } else {
      ids.delete(ticketId);
    }
    save(ids, ticketId);
  }

  /** Adds tickets without touching the anchor, for Shift+↓ and Shift+↑. */
  function add(ticketIds: Id[]) {
    const ids = new Set(store.ids);
    for (const id of ticketIds) {
      ids.add(id);
    }
    let anchorId = store.anchorId;
    if (anchorId === null && ticketIds.length > 0) {
      anchorId = ticketIds[0];
    }
    save(ids, anchorId);
  }

  /** The header box: selects every ticket in the view, or none once they all are. */
  function toggleAll() {
    if (selected.length === tickets.length) {
      save(new Set(), null);
      return;
    }
    save(new Set(tickets.map((ticket) => ticket.id)), null);
  }

  /** Keeps only these selected, e.g. the tickets a bulk change couldn't change. */
  function keepOnly(ticketIds: Id[]) {
    save(new Set(ticketIds), null);
  }

  function clear() {
    save(new Set(), null);
  }

  let headerState: SelectionState = "some";
  if (selected.length === 0) {
    headerState = false;
  } else if (selected.length === tickets.length) {
    headerState = true;
  }

  return { filterKey, selected, headerState, isSelected, toggle, add, toggleAll, keepOnly, clear };
}

export type TicketSelection = ReturnType<typeof useTicketSelection>;
