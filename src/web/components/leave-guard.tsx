import { useEffect, useRef, type ReactNode } from "react";
import { useBlocker } from "react-router";
import { useTranslation } from "react-i18next";
import { ConfirmDialog } from "./modal";

/** True when two plain values (made of strings, numbers, booleans, lists and objects built the same way) are not the same. */
export function valuesDiffer(current: unknown, saved: unknown): boolean {
  return JSON.stringify(current) !== JSON.stringify(saved);
}

interface LeaveGuard {
  /** Render this once in the form: it asks "Leave without saving?" when someone navigates away with unsaved changes. */
  leaveDialog: ReactNode;
  /** Call just before navigating away on purpose (after the first save, after moving to Trash), so nothing asks. */
  leaveWithoutAsking: () => void;
}

/**
 * Keeps unsaved changes from being lost: a move to another page inside the
 * app asks first, and so does closing or reloading the tab. Every form with a
 * Save button uses this, so they all ask the same way.
 */
export function useLeaveGuard(isDirty: boolean): LeaveGuard {
  const { t } = useTranslation();
  const leavingOnPurpose = useRef(false);
  const blocker = useBlocker(() => isDirty && !leavingOnPurpose.current);

  useEffect(() => {
    if (!isDirty) {
      return;
    }
    function askBeforeTabCloses(event: BeforeUnloadEvent) {
      event.preventDefault();
    }
    window.addEventListener("beforeunload", askBeforeTabCloses);
    return () => window.removeEventListener("beforeunload", askBeforeTabCloses);
  }, [isDirty]);

  function keepEditing() {
    if (blocker.state === "blocked") {
      blocker.reset();
    }
  }

  function leaveAnyway() {
    if (blocker.state === "blocked") {
      blocker.proceed();
    }
  }

  function leaveWithoutAsking() {
    leavingOnPurpose.current = true;
  }

  const leaveDialog = (
    <ConfirmDialog
      open={blocker.state === "blocked"}
      onClose={keepEditing}
      onConfirm={leaveAnyway}
      title={t("leaveGuard.title")}
      body={t("leaveGuard.body")}
      confirmLabel={t("leaveGuard.confirm")}
      cancelLabel={t("leaveGuard.keepEditing")}
      danger
    />
  );

  return { leaveDialog, leaveWithoutAsking };
}

/** "Unsaved changes", next to a Save button while the form differs from what is saved. */
export function UnsavedHint() {
  const { t } = useTranslation();
  return <span className="text-[13px] text-muted">{t("leaveGuard.unsaved")}</span>;
}
