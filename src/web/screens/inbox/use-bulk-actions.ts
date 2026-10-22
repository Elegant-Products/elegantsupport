import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { BulkTicketFailure, BulkTicketResult, Id, TicketSummary } from "../../../shared/types";
import type { BulkTicketChange } from "../../api";
import { useBulkUpdateTickets } from "../../api/queries";
import { useToast } from "../../components/toast";
import { errorMessage } from "../../lib/validation";
import { undoSteps } from "./bulk-undo";
import type { TicketSelection } from "./use-ticket-selection";

/**
 * Running a bulk action on the selected tickets. The list changes straight
 * away (useBulkUpdateTickets); one toast says what happened, with Undo. When
 * some tickets can't change, they stay selected and `report` says why for
 * each, next to the bar. When the whole call fails, nothing changes and
 * `report` says so.
 */

/** A ticket the last change skipped, with the number people know it by. */
export interface SkippedTicket {
  number: number;
  reason: string;
}

export type BulkReport = { kind: "failed"; message: string } | { kind: "partial"; skipped: SkippedTicket[] } | { kind: "undoFailed" };

function skippedTickets(tickets: TicketSummary[], failures: BulkTicketFailure[]): SkippedTicket[] {
  const skipped: SkippedTicket[] = [];
  for (const failure of failures) {
    const ticket = tickets.find((candidate) => candidate.id === failure.ticketId);
    skipped.push({ number: ticket?.number ?? 0, reason: failure.reason });
  }
  return skipped;
}

function failedIdsOf(result: BulkTicketResult): Id[] {
  return result.failed.map((failure) => failure.ticketId);
}

export function useBulkActions(selection: TicketSelection) {
  const { t } = useTranslation("bulk");
  const bulkUpdate = useBulkUpdateTickets();
  const { showToast } = useToast();
  // A report belongs to the view it was made in, like the selection.
  const [stored, setStored] = useState<{ filterKey: string; report: BulkReport } | null>(null);
  let report: BulkReport | null = null;
  if (stored && stored.filterKey === selection.filterKey) {
    report = stored.report;
  }

  function setReport(next: BulkReport | null) {
    if (next === null) {
      setStored(null);
      return;
    }
    setStored({ filterKey: selection.filterKey, report: next });
  }

  /** Takes a change back, one bulk call per value the tickets started from. */
  async function undo(before: TicketSummary[], change: BulkTicketChange) {
    let undone = 0;
    for (const step of undoSteps(before, change)) {
      if (step.ticketIds.length === 0) {
        continue;
      }
      try {
        const result = await bulkUpdate.mutateAsync(step);
        undone += result.updated.length;
      } catch {
        setReport({ kind: "undoFailed" });
        return;
      }
    }
    showToast(t("undone", { count: undone }));
  }

  /**
   * Makes `change` to every selected ticket. `describe` writes the toast for
   * the tickets that changed ("Closed 3 tickets").
   */
  async function run(change: BulkTicketChange, describe: (count: number) => string) {
    const tickets = selection.selected;
    setReport(null);
    let result: BulkTicketResult;
    try {
      result = await bulkUpdate.mutateAsync({ ticketIds: tickets.map((ticket) => ticket.id), change });
    } catch (error) {
      setReport({ kind: "failed", message: errorMessage(error, t("failed")) ?? "" });
      return;
    }

    const failedIds = failedIdsOf(result);
    selection.keepOnly(failedIds);
    if (failedIds.length > 0) {
      setReport({ kind: "partial", skipped: skippedTickets(tickets, result.failed) });
    }
    const changed = tickets.filter((ticket) => !failedIds.includes(ticket.id));
    if (changed.length > 0) {
      showToast(describe(changed.length), "success", { label: t("undo"), onSelect: () => void undo(changed, change) });
    }
  }

  return { run, report, dismissReport: () => setReport(null), working: bulkUpdate.isPending };
}
