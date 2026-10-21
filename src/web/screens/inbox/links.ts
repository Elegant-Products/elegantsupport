import type { InboxView, TicketFilter, TicketStatus } from "../../../shared/types";

export const inboxViews: InboxView[] = ["unassigned", "chats", "mine", "ai", "all", "pending", "closed"];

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

/** Opens a ticket from outside the inbox: in "Closed" when it is closed, otherwise in "All open". */
export function ticketPath(ticketId: string, status: TicketStatus): string {
  const view: InboxView = status === "closed" ? "closed" : "all";
  return inboxPath({ view }, ticketId);
}
