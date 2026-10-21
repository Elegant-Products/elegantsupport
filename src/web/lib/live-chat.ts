import type { TicketSummary } from "../../shared/types";

/** When the ticket's chat started waiting for a person, or null when it isn't a waiting chat. */
export function waitingSince(ticket: TicketSummary): string | null {
  if (ticket.chat && ticket.chat.status === "waiting") {
    return ticket.chat.waitingSince;
  }
  return null;
}
