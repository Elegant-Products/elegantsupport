import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { RotateCcw, Trash2 } from "lucide-react";
import type { InTrash, TrashKind, TrashRecords } from "../../shared/types";
import { useDeleteForever } from "../api/queries";
import { IconButton } from "../components/button";
import { ConfirmDialog } from "../components/modal";
import { InlineMessage, Spinner } from "../components/states";
import { RowButton, RowLink, TableRow, Td } from "../components/table";
import { useToast } from "../components/toast";
import type { TrashKindDisplay } from "../extensions";
import { formatDate } from "../lib/format";
import { errorMessage } from "../lib/validation";
import { DaysLeftBadge } from "./days-left";
import { TrashDetailsDialog } from "./trash-details-dialog";
import { useTrashActions, type TrashTarget } from "./use-trash-actions";

interface TrashRowProps {
  display: TrashKindDisplay;
  record: InTrash<TrashRecords[TrashKind]>;
}

/**
 * The first column names the record. It takes the width the other columns
 * leave, so a long name truncates instead of pushing the row's buttons off
 * the table.
 */
function nameColumnClasses(index: number): string | undefined {
  if (index === 0) {
    return "w-full max-w-0";
  }
  return undefined;
}

interface TrashCellProps extends TrashRowProps {
  index: number;
  onOpenDetails: () => void;
}

/** One of the kind's own columns. The first, which names the record, opens its page or its details. */
function TrashCell({ display, record, index, onOpenDetails }: TrashCellProps) {
  const content = display.columns[index].render(record);
  if (index === 0 && display.opensInTrash) {
    return (
      <RowLink to={display.openPath(record)} className="block min-w-0">
        {content}
      </RowLink>
    );
  }
  if (index === 0 && display.trashDetails) {
    return (
      <RowButton onClick={onOpenDetails} className="block w-full min-w-0">
        {content}
      </RowButton>
    );
  }
  return <>{content}</>;
}

/** A spinner while the record is being restored. */
function RestoreIcon({ restoring }: { restoring: boolean }) {
  if (restoring) {
    return <Spinner size={14} />;
  }
  return <RotateCcw className="size-4" aria-hidden="true" />;
}

/** The kind's own warning when deleting takes more with it, or the usual one. */
function deleteForeverBody(display: TrashKindDisplay, record: InTrash<TrashRecords[TrashKind]>, t: TFunction): string {
  const usual = t("trash:deleteForever.body");
  if (!display.deleteForeverWarning) {
    return usual;
  }
  const warning = display.deleteForeverWarning(record);
  if (warning === null) {
    return usual;
  }
  return t(warning.key, warning.values);
}

/** One record in Trash, opening its page or its details: the kind's own columns, when it was trashed, how long it has left, then Restore and Delete forever as icon buttons. */
export function TrashRow({ display, record }: TrashRowProps) {
  const { t } = useTranslation("trash");
  const { showToast } = useToast();
  const trash = useTrashActions();
  const deleteForever = useDeleteForever();
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const name = display.nameOf(record);
  const target: TrashTarget = { kind: display.kind, id: record.id, name };
  const opens = display.opensInTrash || display.trashDetails !== undefined;
  const isPending = trash.isRestoring || deleteForever.isPending;

  async function confirmDelete() {
    try {
      await deleteForever.mutateAsync(target);
    } catch {
      // Shown inside the dialog, read from deleteForever.error.
      return;
    }
    setConfirmingDelete(false);
    showToast(t("toast.deleted", { name }));
  }

  function closeDialog() {
    deleteForever.reset();
    setConfirmingDelete(false);
  }

  return (
    <TableRow linked={opens} pending={isPending}>
      {display.columns.map((column, index) => (
        <Td key={column.labelKey} className={nameColumnClasses(index)}>
          <TrashCell display={display} record={record} index={index} onOpenDetails={() => setDetailsOpen(true)} />
        </Td>
      ))}
      <Td muted nowrap hideWhenNarrow>
        {formatDate(record.trashedAt)}
      </Td>
      <Td nowrap>
        <DaysLeftBadge trashedAt={record.trashedAt} />
      </Td>
      <Td className="relative z-10">
        <div className="flex flex-col items-end gap-1">
          <div className="flex items-center justify-end gap-1">
            <IconButton
              size="small"
              label={t("actions.restore")}
              onClick={() => void trash.restore(target, { openPath: display.openPath(record) })}
              disabled={isPending}
              aria-busy={trash.isRestoring || undefined}
            >
              <RestoreIcon restoring={trash.isRestoring} />
            </IconButton>
            <IconButton size="small" danger label={t("actions.deleteForever")} onClick={() => setConfirmingDelete(true)} disabled={isPending}>
              <Trash2 className="size-4" aria-hidden="true" />
            </IconButton>
          </div>
          {trash.error ? <InlineMessage tone="error">{trash.error}</InlineMessage> : null}
        </div>
        {display.trashDetails && detailsOpen ? (
          <TrashDetailsDialog details={display.trashDetails} record={record} target={target} onClose={() => setDetailsOpen(false)} />
        ) : null}
        <ConfirmDialog
          open={confirmingDelete}
          onClose={closeDialog}
          onConfirm={() => void confirmDelete()}
          title={t("deleteForever.title", { name })}
          body={deleteForeverBody(display, record, t)}
          confirmLabel={t("actions.deleteForever")}
          danger
          loading={deleteForever.isPending}
          error={errorMessage(deleteForever.error, t("common:states.saveFailed"))}
        />
      </Td>
    </TableRow>
  );
}
