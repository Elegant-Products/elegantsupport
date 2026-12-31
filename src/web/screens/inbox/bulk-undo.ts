import type { BulkTicketChange, Id, TicketSummary } from "../../../shared/types";
import { assigneeValue } from "./ticket-options";

/**
 * How Undo takes a bulk change back. The tickets may have started from
 * different places (one was Pending, two were Open), so Undo is one bulk
 * change per starting value.
 */

export interface BulkStep {
  ticketIds: Id[];
  change: BulkTicketChange;
}

/** One step per distinct value: `keyOf` names the value, `changeFor` builds the change that sets it back. */
function stepsByValue(tickets: TicketSummary[], keyOf: (ticket: TicketSummary) => string, changeFor: (ticket: TicketSummary) => BulkTicketChange): BulkStep[] {
  const steps = new Map<string, BulkStep>();
  for (const ticket of tickets) {
    const key = keyOf(ticket);
    const step = steps.get(key);
    if (step) {
      step.ticketIds.push(ticket.id);
    } else {
      steps.set(key, { ticketIds: [ticket.id], change: changeFor(ticket) });
    }
  }
  return [...steps.values()];
}

function idsOf(tickets: TicketSummary[]): Id[] {
  return tickets.map((ticket) => ticket.id);
}

/** Only the tickets the tag was new on lose it again. */
function withoutTag(tickets: TicketSummary[], tagId: Id): Id[] {
  const ids: Id[] = [];
  for (const ticket of tickets) {
    if (!ticket.tagIds.includes(tagId)) {
      ids.push(ticket.id);
    }
  }
  return ids;
}

/** The steps that put `changed` (the tickets as they were before `change`) back. */
export function undoSteps(changed: TicketSummary[], change: BulkTicketChange): BulkStep[] {
  switch (change.kind) {
    case "assign":
      return stepsByValue(
        changed,
        (ticket) => assigneeValue(ticket.assignee),
        (ticket) => ({ kind: "assign", assignee: ticket.assignee }),
      );
    case "status":
      return stepsByValue(
        changed,
        (ticket) => ticket.status,
        // Tickets that were closed before go back without asking their customers for a rating again.
        (ticket) => ({ kind: "status", status: ticket.status, askForRating: false }),
      );
    case "priority":
      return stepsByValue(
        changed,
        (ticket) => ticket.priority,
        (ticket) => ({ kind: "priority", priority: ticket.priority }),
      );
    case "addTag":
      return [{ ticketIds: withoutTag(changed, change.tagId), change: { kind: "removeTag", tagId: change.tagId } }];
    case "removeTag":
      return [{ ticketIds: idsOf(changed), change: { kind: "addTag", tagId: change.tagId } }];
    case "trash":
      return [{ ticketIds: idsOf(changed), change: { kind: "restore" } }];
    case "restore":
      return [{ ticketIds: idsOf(changed), change: { kind: "trash" } }];
  }
}
