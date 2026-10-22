import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { InTrash, TrashKind, TrashRecords } from "../../shared/types";
import { useDeleteForever } from "../api/queries";
import { Button } from "../components/button";
import { ConfirmDialog } from "../components/modal";
import { InlineMessage } from "../components/states";
import { TableRow, Td } from "../components/table";
import { useToast } from "../components/toast";
import type { TrashKindDisplay } from "../extensions";
import { formatDate } from "../lib/format";
import { errorMessage } from "../lib/validation";
import { DaysLeftBadge } from "./days-left";
import { useTrashActions, type TrashTarget } from "./use-trash-actions";

interface TrashRowProps {
  display: TrashKindDisplay;
  record: InTrash<TrashRecords[TrashKind]>;
}

/** One record in Trash: the kind's own columns, when it was trashed, how long it has left, then Restore and Delete forever. */
export function TrashRow({ display, record }: TrashRowProps) {
  const { t } = useTranslation("trash");
  const { showToast } = useToast();
  const trash = useTrashActions();
  const deleteForever = useDeleteForever();
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const name = display.nameOf(record);
  const target: TrashTarget = { kind: display.kind, id: record.id, name };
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
    <TableRow pending={isPending}>
      {display.columns.map((column) => (
        <Td key={column.labelKey}>{column.render(record)}</Td>
      ))}
      <Td muted nowrap>
        {formatDate(record.trashedAt)}
      </Td>
      <Td nowrap>
        <DaysLeftBadge trashedAt={record.trashedAt} />
      </Td>
      <Td>
        <div className="flex flex-col items-end gap-1">
          <div className="flex justify-end gap-2">
            <Button
              size="small"
              onClick={() => void trash.restore(target, { openPath: display.openPath(record) })}
              loading={trash.isRestoring}
              disabled={isPending}
            >
              {t("actions.restore")}
            </Button>
            <Button size="small" variant="danger" onClick={() => setConfirmingDelete(true)} disabled={isPending}>
              {t("actions.deleteForever")}
            </Button>
          </div>
          {trash.error ? <InlineMessage tone="error">{trash.error}</InlineMessage> : null}
        </div>
        <ConfirmDialog
          open={confirmingDelete}
          onClose={closeDialog}
          onConfirm={() => void confirmDelete()}
          title={t("deleteForever.title", { name })}
          body={t("deleteForever.body")}
          confirmLabel={t("actions.deleteForever")}
          danger
          loading={deleteForever.isPending}
          error={errorMessage(deleteForever.error, t("common:states.saveFailed"))}
        />
      </Td>
    </TableRow>
  );
}
