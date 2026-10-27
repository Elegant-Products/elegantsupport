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
 *
 * The toasts wait on mutateAsync rather than mutate's callbacks, so they still
 * show when the screen has gone by then: the restored row has left the Trash
 * list, or Undo was pressed after leaving the page.
 */
export function useTrashActions() {
  const { t } = useTranslation("trash");
  const { showToast } = useToast();
  const navigate = useNavigate();
  const moveMutation = useMoveToTrash();
  const restoreMutation = useRestoreFromTrash();

  function restoredMessage(target: TrashTarget): string {
    const toastKey = getTrashKind(target.kind)?.restoredToastKey ?? "trash:toast.restored";
    return t(toastKey, { name: target.name });
  }

  /** Restores the record and says so. Returns false when it failed, which the screen shows from `error`. */
  async function restore(target: TrashTarget, options: RestoreOptions = {}): Promise<boolean> {
    try {
      await restoreMutation.mutateAsync(target);
    } catch {
      return false;
    }
    const openPath = options.openPath;
    if (openPath) {
      showToast(restoredMessage(target), "success", { label: t("toast.open"), onSelect: () => navigate(openPath) });
      return true;
    }
    showToast(restoredMessage(target));
    return true;
  }

  /** The toast's Undo. The screen it was pressed on may be gone, so a failure is said in a toast that offers Retry. */
  async function undoMove(target: TrashTarget) {
    const restored = await restore(target);
    if (!restored) {
      showToast(t("toast.undoFailed", { name: target.name }), "error", { label: t("toast.retry"), onSelect: () => void undoMove(target) });
    }
  }

  /** Moves the record to Trash, then runs `onMoved` (e.g. to leave its page) and offers Undo. */
  async function moveToTrash(target: TrashTarget, onMoved?: () => void) {
    try {
      await moveMutation.mutateAsync(target);
    } catch {
      // Shown by the screen, read from `error`.
      return;
    }
    onMoved?.();
    showToast(t("toast.moved", { name: target.name }), "success", { label: t("toast.undo"), onSelect: () => void undoMove(target) });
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
