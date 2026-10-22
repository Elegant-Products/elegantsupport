import type { InboxView, Ticket, TicketFilter } from "../../../shared/types";
import { isInView, orderForView } from "../../../shared/inbox-views";
import * as data from "./fixtures";

/** Which tickets each inbox view shows. Which view a ticket belongs in, and the order, is shared/inbox-views.ts. */

function matchesView(ticket: Ticket, view: InboxView): boolean {
  return isInView(ticket, view, data.currentAgentId);
}

function matchesSearch(ticket: Ticket, search: string): boolean {
  const needle = search.trim().toLowerCase();
  if (needle === "") {
    return true;
  }
  const searchedText = [ticket.subject, ticket.customerName, `#${ticket.number}`];
  for (const message of ticket.messages) {
    searchedText.push(message.body);
  }
  return searchedText.join(" ").toLowerCase().includes(needle);
}

function matchesFilter(ticket: Ticket, filter: TicketFilter): boolean {
  if (!matchesView(ticket, filter.view)) {
    return false;
  }
  if (filter.mailboxId && ticket.mailboxId !== filter.mailboxId) {
    return false;
  }
  if (filter.tagId && !ticket.tagIds.includes(filter.tagId)) {
    return false;
  }
  return matchesSearch(ticket, filter.search ?? "");
}

/** The tickets a view and its filters show, in the order the list shows them. */
export function ticketsMatching(tickets: Ticket[], filter: TicketFilter): Ticket[] {
  const matching: Ticket[] = [];
  for (const ticket of tickets) {
    if (matchesFilter(ticket, filter)) {
      matching.push(ticket);
    }
  }
  return matching.sort(orderForView(filter.view));
}
