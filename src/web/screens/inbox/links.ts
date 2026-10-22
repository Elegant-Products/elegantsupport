import type { InboxView, TicketFilter, TicketStatus, TicketSummary } from "../../../shared/types";

export const inboxViews: InboxView[] = ["unassigned", "chats", "mine", "ai", "all", "pending", "snoozed", "closed"];

/** Turns the :view part of the URL into a known view, falling back to Unassigned. */
export function readView(value: string | undefined): InboxView {
  const match = inboxViews.find((view) => view === value);
  return match ?? "unassigned";
}

/** Builds an inbox URL that keeps the current filters. */
export function inboxPath(filter: TicketFilter, ticketId?: string): string {
  const params = new URLSearchParams();
  if (filter.mailboxId) {
    params.set("mailbox", filter.mailboxId);
  }
  if (filter.tagId) {
    params.set("tag", filter.tagId);
  }
  if (filter.search) {
    params.set("search", filter.search);
  }
  const query = params.toString();
  const path = ticketId ? `/inbox/${filter.view}/${ticketId}` : `/inbox/${filter.view}`;
  return query ? `${path}?${query}` : path;
}

/** The view a ticket lives in when it is opened from outside the inbox: Snoozed while snoozed, Closed once closed, otherwise All open. */
function homeViewOf(status: TicketStatus, snoozedUntil: string | null): InboxView {
  if (snoozedUntil !== null) {
    return "snoozed";
  }
  if (status === "closed") {
    return "closed";
  }
  return "all";
}

/** Opens a ticket from outside the inbox (search, notifications, a customer's page) in the view it lives in. */
export function ticketPath(ticketId: string, status: TicketStatus, snoozedUntil: string | null): string {
  return inboxPath({ view: homeViewOf(status, snoozedUntil) }, ticketId);
}

/** Where to go once a ticket leaves the list: the next ticket, the previous one if it was last, or the list itself. */
export function pathAfterLeaving(filter: TicketFilter, tickets: TicketSummary[], ticketId: string): string {
  const index = tickets.findIndex((ticket) => ticket.id === ticketId);
  const next = tickets[index + 1];
  if (index !== -1 && next) {
    return inboxPath(filter, next.id);
  }
  const previous = tickets[index - 1];
  if (index > 0 && previous) {
    return inboxPath(filter, previous.id);
  }
  return inboxPath(filter);
}
