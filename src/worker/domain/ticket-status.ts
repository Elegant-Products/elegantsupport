import type { TicketStatus } from "../../shared/types";
import { isoTime } from "../lib/time";

/**
 * Every write of a ticket's status goes through statusColumns, so closed_at always says
 * when the ticket was last closed (and is null while it isn't): reports read resolution
 * times from it.
 */
export function statusColumns(status: TicketStatus, now: Date): { status: TicketStatus; closedAt: string | null } {
  if (status === "closed") {
    return { status, closedAt: isoTime(now) };
  }
  return { status, closedAt: null };
}
