import { useTranslation } from "react-i18next";
import type { InTrash, TrashKind, TrashRecords } from "../../shared/types";
import { Button } from "../components/button";
import { Modal } from "../components/modal";
import type { TrashDetails } from "../extensions";
import { RestoreButton } from "./restore-button";
import { TrashedNotice } from "./trashed-notice";
import type { TrashTarget } from "./use-trash-actions";

interface TrashDetailsDialogProps {
  details: TrashDetails<TrashKind>;
  record: InTrash<TrashRecords[TrashKind]>;
  target: TrashTarget;
  onClose: () => void;
}

/** A record in Trash that has no page of its own, opened from its row: what it holds, to read, and Restore. Restoring takes the row, and this with it. */
export function TrashDetailsDialog({ details, record, target, onClose }: TrashDetailsDialogProps) {
  const { t } = useTranslation("trash");
  return (
    <Modal
      open
      onClose={onClose}
      title={target.name}
      width="wide"
      footer={
        <>
          <Button onClick={onClose}>{t("common:actions.close")}</Button>
          <RestoreButton target={target} />
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <TrashedNotice trashedAt={record.trashedAt} title={t(details.noticeKey)} />
        {details.render(record)}
      </div>
    </Modal>
  );
}
