import type { InboxView, Ticket, TicketFilter } from "../../../shared/types";
import { waitingSince } from "../../lib/live-chat";
import * as data from "./fixtures";

/** Which tickets each inbox view shows, and in what order. */

function isOpenChat(ticket: Ticket): boolean {
  return ticket.status !== "closed" && ticket.chat !== null && ticket.chat.status !== "ended";
}

function matchesView(ticket: Ticket, view: InboxView): boolean {
  switch (view) {
    case "unassigned":
      return ticket.status !== "closed" && ticket.assignee.kind === "none";
    case "chats":
      return isOpenChat(ticket);
    case "mine":
      return ticket.status !== "closed" && ticket.assignee.kind === "agent" && ticket.assignee.agentId === data.currentAgentId;
    case "ai":
      return ticket.status !== "closed" && ticket.assignee.kind === "ai";
    case "pending":
      return ticket.status === "pending";
    case "closed":
      return ticket.status === "closed";
    default:
      return ticket.status !== "closed";
  }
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

export function newestFirst(a: { lastMessageAt: string }, b: { lastMessageAt: string }): number {
  return b.lastMessageAt.localeCompare(a.lastMessageAt);
}

/** Live chats: waiting ones first, longest wait first, then the rest newest first. */
function chatQueueOrder(a: Ticket, b: Ticket): number {
  const aWaiting = waitingSince(a);
  const bWaiting = waitingSince(b);
  if (aWaiting !== null && bWaiting !== null) {
    return aWaiting.localeCompare(bWaiting);
  }
  if (aWaiting !== null) {
    return -1;
  }
  if (bWaiting !== null) {
    return 1;
  }
  return newestFirst(a, b);
}

function orderFor(view: InboxView): (a: Ticket, b: Ticket) => number {
  if (view === "chats") {
    return chatQueueOrder;
  }
  return newestFirst;
}

/** The tickets a view and its filters show, in the order the list shows them. */
export function ticketsMatching(tickets: Ticket[], filter: TicketFilter): Ticket[] {
  const matching: Ticket[] = [];
  for (const ticket of tickets) {
    if (matchesFilter(ticket, filter)) {
      matching.push(ticket);
    }
  }
  return matching.sort(orderFor(filter.view));
}

export function countInView(tickets: Ticket[], view: InboxView): number {
  let count = 0;
  for (const ticket of tickets) {
    if (matchesView(ticket, view)) {
      count += 1;
    }
  }
  return count;
}
