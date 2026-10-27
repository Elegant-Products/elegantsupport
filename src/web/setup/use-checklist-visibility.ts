import { useTranslation } from "react-i18next";
import { useSetSetupChecklistDismissed } from "../api/queries";
import { useToast } from "../components/toast";

/**
 * Hides the setup checklist for the signed-in agent. The toast says where to
 * find it again and offers Undo. The card that was hidden has gone by then,
 * so this waits for the save with mutateAsync rather than a callback on the card.
 */
export function useHideSetupChecklist(onHidden?: () => void) {
  const { t } = useTranslation("setup");
  const { showToast } = useToast();
  const setDismissed = useSetSetupChecklistDismissed();

  /** The toast's Undo. The card is gone by now, so a failure is said in a toast that offers Retry. */
  async function undoHide() {
    try {
      await setDismissed.mutateAsync(false);
    } catch {
      showToast(t("hidden.undoFailed"), "error", { label: t("hidden.retry"), onSelect: () => void undoHide() });
    }
  }

  async function hide() {
    try {
      await setDismissed.mutateAsync(true);
    } catch {
      // The card stays and says so (hideFailed).
      return;
    }
    showToast(t("hidden.toast"), "info", { label: t("hidden.undo"), onSelect: () => void undoHide() });
    if (onHidden) {
      onHidden();
    }
  }

  return { hide: () => void hide(), hiding: setDismissed.isPending, hideFailed: setDismissed.isError };
}

/** Shows the checklist again, from the account menu. */
export function useReopenSetupChecklist() {
  const setDismissed = useSetSetupChecklistDismissed();
  return () => setDismissed.mutate(false);
}
