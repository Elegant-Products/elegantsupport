import type { Ticket } from "../../../shared/types";
import { appendMessage } from "./store";

/** Snoozed tickets coming back: when their time comes (live-chat.ts checks), or sooner when the customer replies. */

/** The ticket leaves Snoozed and returns to Open, and the thread says so. */
export function endSnooze(ticket: Ticket): void {
  ticket.snoozedUntil = null;
  ticket.status = "open";
  appendMessage(ticket, { kind: "event", authorId: "", authorName: "", body: "", event: "snoozeEnded" });
}

/** The snoozed tickets whose time has come, Trash left out. */
export function snoozesDue(tickets: Ticket[], now: number): Ticket[] {
  const due: Ticket[] = [];
  for (const ticket of tickets) {
    const until = ticket.snoozedUntil;
    if (until !== null && ticket.trashedAt === null && Date.parse(until) <= now) {
      due.push(ticket);
    }
  }
  return due;
}
