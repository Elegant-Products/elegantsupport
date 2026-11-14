import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Merge, Trash2, X } from "lucide-react";
import type { Tag, TicketSummary } from "../../../shared/types";
import { Button, IconButton } from "../../components/button";
import { Callout } from "../../components/callout";
import { InlineMessage } from "../../components/states";
import { SelectionCheckbox } from "../../components/toggles";
import { AssignMenu, PriorityMenu, StatusMenu, TagMenu } from "./bulk-menus";
import { MergeModal } from "./merge-modal";
import type { BulkReport, useBulkActions } from "./use-bulk-actions";
import type { TicketSelection } from "./use-ticket-selection";
import { useCanTrash } from "../../lib/permissions";

type BulkActions = ReturnType<typeof useBulkActions>;

/** Merging needs one customer, and tickets that haven't been merged away already. */
function canMerge(tickets: TicketSummary[]): boolean {
  const customerId = tickets[0]?.customerId;
  for (const ticket of tickets) {
    if (ticket.customerId !== customerId || ticket.mergedInto !== null) {
      return false;
    }
  }
  return tickets.length > 0;
}

interface BulkBarProps {
  selection: TicketSelection;
  bulk: BulkActions;
  tags: Tag[];
}

/** Stands in for the list header while tickets are selected: how many, and what to do with them. */
export function BulkBar({ selection, bulk, tags }: BulkBarProps) {
  const { t } = useTranslation("bulk");
  const [merging, setMerging] = useState(false);
  const selected = selection.selected;
  const canTrash = useCanTrash("conversation");

  function moveToTrash() {
    void bulk.run({ kind: "trash" }, (count) => t("done.trashed", { count }));
  }

  return (
    <div className="flex flex-col gap-2 border-b border-line bg-brand-50 py-3 pr-3 pl-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1">
          <SelectionCheckbox checked={selection.headerState} label={t("selectAll")} onToggle={() => selection.toggleAll()} />
          <h1 className="truncate text-base font-semibold">{t("selected", { count: selected.length })}</h1>
        </div>
        <Button variant="ghost" size="small" onClick={selection.clear}>
          <X className="size-4" aria-hidden="true" />
          {t("clear")}
        </Button>
      </div>
      <div className="flex flex-wrap items-center gap-1" role="toolbar" aria-label={t("selected", { count: selected.length })}>
        <AssignMenu selected={selected} run={bulk.run} />
        <StatusMenu selected={selected} run={bulk.run} />
        <PriorityMenu selected={selected} run={bulk.run} />
        <TagMenu selected={selected} run={bulk.run} tags={tags} />
        {canMerge(selected) ? (
          <IconButton size="small" label={t("actions.merge")} onClick={() => setMerging(true)}>
            <Merge className="size-4" aria-hidden="true" />
          </IconButton>
        ) : null}
        {canTrash ? (
          <IconButton size="small" danger label={t("actions.trash")} onClick={moveToTrash}>
            <Trash2 className="size-4" aria-hidden="true" />
          </IconButton>
        ) : null}
      </div>
      {merging ? <MergeModal tickets={selected} open onClose={() => setMerging(false)} onMerged={selection.clear} /> : null}
    </div>
  );
}

/** What the last bulk change couldn't do, under the bar or the header. */
export function BulkReportNotice({ report, onDismiss }: { report: BulkReport; onDismiss: () => void }) {
  const { t } = useTranslation("bulk");

  let body = <InlineMessage tone="error">{t("undoFailed")}</InlineMessage>;
  if (report.kind === "failed") {
    body = <InlineMessage tone="error">{report.message}</InlineMessage>;
  }
  if (report.kind === "partial") {
    body = (
      <Callout tone="warn" title={t("partialTitle", { count: report.skipped.length })}>
        <ul className="flex flex-col gap-0.5 text-[13px]">
          {report.skipped.map((skipped) => (
            <li key={skipped.number}>{t("skipped", { number: skipped.number, reason: skipped.reason })}</li>
          ))}
        </ul>
        <p className="mt-1 text-[13px] text-muted">{t("partialHint")}</p>
      </Callout>
    );
  }

  return (
    <div className="flex items-start gap-1 border-b border-line py-2 pr-3 pl-4">
      <div className="min-w-0 flex-1">{body}</div>
      <IconButton size="small" label={t("dismiss")} onClick={onDismiss}>
        <X className="size-3.5" aria-hidden="true" />
      </IconButton>
    </div>
  );
}
