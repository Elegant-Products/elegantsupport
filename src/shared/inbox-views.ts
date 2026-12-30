import type { Id, InboxCounts, InboxView, TicketSummary } from "./types";

/**
 * Which inbox view a ticket belongs in, the order each view lists its tickets in,
 * and the counts beside the views. The Worker's lists and the dashboard share it:
 * the dashboard uses it to take a ticket out of a list straight away when a change
 * moves it to another view.
 */

function isOpenChat(ticket: TicketSummary): boolean {
  return ticket.status !== "closed" && ticket.chat !== null && ticket.chat.status !== "ended";
}

function isSnoozed(ticket: TicketSummary): boolean {
  return ticket.snoozedUntil !== null;
}

/** A snoozed ticket shows only in Snoozed until it comes back. `currentAgentId` decides "Mine". */
export function isInView(ticket: TicketSummary, view: InboxView, currentAgentId: Id): boolean {
  if (view === "snoozed") {
    return isSnoozed(ticket);
  }
  if (isSnoozed(ticket)) {
    return false;
  }
  switch (view) {
    case "unassigned":
      return ticket.status !== "closed" && ticket.assignee.kind === "none";
    case "chats":
      return isOpenChat(ticket);
    case "mine":
      return ticket.status !== "closed" && ticket.assignee.kind === "agent" && ticket.assignee.agentId === currentAgentId;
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

// ---------- Order ----------

/** When the ticket's chat started waiting for a person, or null when it isn't a waiting chat. */
export function waitingSince(ticket: TicketSummary): string | null {
  if (ticket.chat && ticket.chat.status === "waiting") {
    return ticket.chat.waitingSince;
  }
  return null;
}

export function newestFirst(a: { lastMessageAt: string }, b: { lastMessageAt: string }): number {
  return b.lastMessageAt.localeCompare(a.lastMessageAt);
}

/** Live chats: waiting ones first, longest wait first, then the rest newest first. */
function chatQueueOrder(a: TicketSummary, b: TicketSummary): number {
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

/** Snoozed: the one coming back soonest first. */
function wakesSoonestFirst(a: TicketSummary, b: TicketSummary): number {
  return (a.snoozedUntil ?? "").localeCompare(b.snoozedUntil ?? "");
}

/** How a view orders its tickets, for Array.sort. */
export function orderForView(view: InboxView): (a: TicketSummary, b: TicketSummary) => number {
  if (view === "chats") {
    return chatQueueOrder;
  }
  if (view === "snoozed") {
    return wakesSoonestFirst;
  }
  return newestFirst;
}

// ---------- Counts ----------

function countInView(tickets: TicketSummary[], view: InboxView, currentAgentId: Id): number {
  let count = 0;
  for (const ticket of tickets) {
    if (isInView(ticket, view, currentAgentId)) {
      count += 1;
    }
  }
  return count;
}

/** The numbers beside each view in the inbox's sidebar. `tickets` leaves out Trash. */
export function countInboxViews(tickets: TicketSummary[], currentAgentId: Id): Omit<InboxCounts, "hasConversations"> {
  return {
    unassigned: countInView(tickets, "unassigned", currentAgentId),
    chats: countInView(tickets, "chats", currentAgentId),
    mine: countInView(tickets, "mine", currentAgentId),
    ai: countInView(tickets, "ai", currentAgentId),
    all: countInView(tickets, "all", currentAgentId),
    pending: countInView(tickets, "pending", currentAgentId),
    snoozed: countInView(tickets, "snoozed", currentAgentId),
  };
}

/**
 * How many tickets the agent has to read: unread ones assigned to them or to nobody, leaving
 * out snoozed and closed ones. The number on the apps' icon. `tickets` leaves out Trash.
 */
export function countUnreadForAgent(tickets: TicketSummary[], currentAgentId: Id): number {
  let count = 0;
  for (const ticket of tickets) {
    const isTheirs = isInView(ticket, "mine", currentAgentId) || isInView(ticket, "unassigned", currentAgentId);
    if (ticket.unread && isTheirs) {
      count += 1;
    }
  }
  return count;
}
