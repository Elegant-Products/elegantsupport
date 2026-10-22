import { useNavigate } from "react-router";
import type { TicketFilter, TicketSummary } from "../../../shared/types";
import { useShortcut } from "../../shortcuts/handlers";
import { inboxPath } from "./links";
import type { TicketSelection } from "./use-ticket-selection";

/**
 * Selecting from the keyboard, with the open ticket as the cursor:
 * Shift+Space ticks or unticks it, and Shift+↓ / Shift+↑ tick it and the
 * next or previous ticket, then open that one, so holding Shift and stepping
 * grows the selection.
 */
export function useSelectionShortcuts(filter: TicketFilter, tickets: TicketSummary[], openTicketId: string | undefined, selection: TicketSelection) {
  const navigate = useNavigate();

  function toggleOpen() {
    if (openTicketId && tickets.some((ticket) => ticket.id === openTicketId)) {
      selection.toggle(openTicketId, false);
    }
  }

  function extend(direction: 1 | -1) {
    if (tickets.length === 0) {
      return;
    }
    const index = tickets.findIndex((ticket) => ticket.id === openTicketId);
    if (index === -1) {
      selection.add([tickets[0].id]);
      navigate(inboxPath(filter, tickets[0].id));
      return;
    }
    const next = tickets[index + direction];
    if (!next) {
      selection.add([tickets[index].id]);
      return;
    }
    selection.add([tickets[index].id, next.id]);
    navigate(inboxPath(filter, next.id));
  }

  useShortcut("list.select", toggleOpen);
  useShortcut("list.extendDown", () => extend(1));
  useShortcut("list.extendUp", () => extend(-1));
}
