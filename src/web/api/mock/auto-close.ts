import type { AutoCloseSettings } from "../../../shared/types";
import { ApiError } from "../client";
import { automationStore } from "./automations-store";
import { appendMessage, store } from "./store";

/**
 * Auto-close in the mock. The Worker will run the sweep on a schedule; the
 * mock runs it when the page loads and whenever the setting is saved. A ticket
 * counts as left in Pending once nobody has written on it for the set days.
 * Closing it this way doesn't start any rules.
 */

const DAY_MS = 24 * 60 * 60_000;
const MAX_DAYS = 365;

export function closeStalePendingTickets(): void {
  const { enabled, days } = automationStore.autoClose;
  if (!enabled) {
    return;
  }
  const cutoff = Date.now() - days * DAY_MS;
  for (const ticket of store.tickets) {
    const isStale = new Date(ticket.lastMessageAt).getTime() <= cutoff;
    // A snoozed ticket is left alone: its snooze is a promise to bring it back.
    const isSnoozed = ticket.snoozedUntil !== null;
    if (ticket.trashedAt === null && ticket.status === "pending" && !isSnoozed && isStale) {
      ticket.status = "closed";
      const event = appendMessage(ticket, { kind: "event", authorId: "automation", authorName: "", body: "", event: "autoClosed" });
      event.eventDetail = String(days);
    }
  }
}

export function saveAutoClose(changes: Partial<AutoCloseSettings>): AutoCloseSettings {
  const settings = { ...automationStore.autoClose, ...changes };
  const wholeDays = Number.isInteger(settings.days) && settings.days >= 1 && settings.days <= MAX_DAYS;
  if (!wholeDays) {
    throw new ApiError(`Auto-close needs a whole number of days from 1 to ${MAX_DAYS}.`, 422);
  }
  automationStore.autoClose = settings;
  closeStalePendingTickets();
  return automationStore.autoClose;
}
