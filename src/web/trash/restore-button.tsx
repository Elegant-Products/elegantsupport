import { useTranslation } from "react-i18next";
import { RotateCcw } from "lucide-react";
import { Button } from "../components/button";
import { InlineMessage } from "../components/states";
import { useCanTrash } from "../lib/permissions";
import { useTrashActions, type TrashTarget } from "./use-trash-actions";

interface RestoreButtonProps {
  target: TrashTarget;
  size?: "small";
}

/** Restore, on the page of a record in Trash, where Move to trash usually is. Hidden from people who can't restore this kind. */
export function RestoreButton({ target, size }: RestoreButtonProps) {
  const { t } = useTranslation("trash");
  const trash = useTrashActions();
  const canRestore = useCanTrash(target.kind);
  if (!canRestore) {
    return null;
  }
  return (
    <>
      {trash.error ? <InlineMessage tone="error">{trash.error}</InlineMessage> : null}
      <Button size={size} icon={<RotateCcw className="size-4" aria-hidden="true" />} onClick={() => void trash.restore(target)} loading={trash.isRestoring}>
        {t("actions.restore")}
      </Button>
    </>
  );
}
