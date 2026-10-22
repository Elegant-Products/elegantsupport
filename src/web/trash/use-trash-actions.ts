import { useNavigate } from "react-router";
import { useTranslation } from "react-i18next";
import type { TrashItemRef } from "../api/queries";
import { useMoveToTrash, useRestoreFromTrash } from "../api/queries";
import { useToast } from "../components/toast";
import { getTrashKind } from "../extensions";
import { errorMessage } from "../lib/validation";

/** A record on its way to Trash or back, with the name the toasts use. */
export interface TrashTarget extends TrashItemRef {
  name: string;
}

interface RestoreOptions {
  /** Adds "Open" to the toast, going here. */
  openPath?: string;
}

/**
 * Moving to Trash and restoring, the same everywhere. Moving needs no
 * confirmation because the toast offers Undo. A failure is returned as
 * `error`, for the screen to show next to the control that was used.
 */
export function useTrashActions() {
  const { t } = useTranslation("trash");
  const { showToast } = useToast();
  const navigate = useNavigate();
  const moveMutation = useMoveToTrash();
  const restoreMutation = useRestoreFromTrash();

  function restoredMessage(target: TrashTarget): string {
    const message = t("toast.restored", { name: target.name });
    const noteKey = getTrashKind(target.kind)?.restoredNoteKey;
    if (!noteKey) {
      return message;
    }
    return `${message} ${t(noteKey)}`;
  }

  function restore(target: TrashTarget, options: RestoreOptions = {}) {
    restoreMutation.mutate(target, {
      onSuccess: () => {
        const openPath = options.openPath;
        if (openPath) {
          showToast(restoredMessage(target), "success", { label: t("toast.open"), onSelect: () => navigate(openPath) });
          return;
        }
        showToast(restoredMessage(target));
      },
    });
  }

  /** Moves the record to Trash, then runs `onMoved` (e.g. to leave its page) and offers Undo. */
  function moveToTrash(target: TrashTarget, onMoved?: () => void) {
    moveMutation.mutate(target, {
      onSuccess: () => {
        onMoved?.();
        showToast(t("toast.moved", { name: target.name }), "success", { label: t("toast.undo"), onSelect: () => restore(target) });
      },
    });
  }

  const failure = moveMutation.error ?? restoreMutation.error;
  return {
    moveToTrash,
    restore,
    isMoving: moveMutation.isPending,
    isRestoring: restoreMutation.isPending,
    error: errorMessage(failure, t("common:states.saveFailed")),
  };
}
