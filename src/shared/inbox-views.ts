import type { Id, InboxView, TicketSummary } from "./types";

/**
 * Which inbox view a ticket belongs in. The Worker's lists and the dashboard
 * share it: the dashboard uses it to take a ticket out of a list straight
 * away when a change moves it to another view.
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
