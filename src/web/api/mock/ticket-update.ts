import type { LiveChat, Ticket, TicketPatch } from "../../../shared/types";
import { ApiError } from "../client";
import { appendMessage, currentAgent } from "./store";
import { applyTicketPatch } from "./tickets";
import { isTrashed } from "./trash";
import { askForRating } from "./satisfaction";
import { runAutomations } from "./automation-engine";

/**
 * Changing a ticket's properties, the same way whether one ticket changes
 * (updateTicket) or many at once (bulkUpdateTickets).
 */

/** Ends a waiting or active chat the way End chat does: the customer goes offline and sees "Chat ended" in the thread. */
export function endLiveChat(ticket: Ticket, chat: LiveChat): void {
  const me = currentAgent();
  chat.status = "ended";
  chat.waitingSince = null;
  chat.customerOnline = false;
  chat.customerTyping = false;
  appendMessage(ticket, { kind: "event", authorId: me.id, authorName: me.name, body: "", event: "ended" });
}

/** Snoozing needs a time that hasn't passed yet. */
function checkSnoozeTime(patch: TicketPatch): void {
  const until = patch.snoozedUntil;
  if (until && Date.parse(until) <= Date.now()) {
    throw new ApiError("That time has already passed. Pick a time in the future.", 422);
  }
}

/** A merged ticket keeps only its history; its conversation goes on in the ticket it was merged into. */
export function checkNotMerged(ticket: Ticket): void {
  if (ticket.mergedInto !== null) {
    throw new ApiError(`It was merged into #${ticket.mergedInto.number}. Make changes there.`, 409);
  }
}

/** A ticket in Trash has to be restored before it can be worked on. */
export function checkNotTrashed(ticket: Ticket): void {
  if (isTrashed(ticket)) {
    throw new ApiError("It's in Trash. Restore it first.", 409);
  }
}

export function updateTicketFields(ticket: Ticket, patch: TicketPatch): void {
  checkNotMerged(ticket);
  checkNotTrashed(ticket);
  checkSnoozeTime(patch);
  // However the ticket is closed (header, Overview, shortcut, palette, bulk), a chat that is still live ends first.
  const chat = ticket.chat;
  if (patch.status === "closed" && chat && chat.status !== "ended") {
    endLiveChat(ticket, chat);
  }
  const statusBefore = ticket.status;
  const { askForRating: wantsRating = true, ...properties } = patch;
  applyTicketPatch(ticket, properties);
  // A closed ticket has nothing to come back for.
  if (patch.status === "closed") {
    ticket.snoozedUntil = null;
  }
  // Closing a ticket asks the customer to rate it (satisfaction.ts), unless the agent said not to.
  if (statusBefore !== "closed" && ticket.status === "closed" && wantsRating) {
    askForRating(ticket);
  }
  if (ticket.status !== statusBefore) {
    runAutomations("status_changed", ticket);
  }
}
