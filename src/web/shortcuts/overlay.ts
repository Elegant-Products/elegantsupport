import { createOpenState } from "../lib/open-state";
import { isDialogOpen, isRecordingShortcut, isTyping } from "./guards";

/**
 * The Shift overlay: hold Shift on its own and small keycaps appear on the
 * controls that have a Shift+letter shortcut. Releasing Shift, pressing any
 * other key, leaving the window or firing a shortcut hides them.
 */

/** A short wait, so a quick Shift+letter press doesn't flash the badges. */
const REVEAL_DELAY_MS = 200;

/** Whether the badges show. */
const overlay = createOpenState();
let revealTimer: ReturnType<typeof setTimeout> | undefined;

export function hideShiftOverlay(): void {
  clearTimeout(revealTimer);
  overlay.close();
}

/** True while the badges should show. */
export function useShiftOverlay(): boolean {
  return overlay.useIsOpen();
}

function isShiftAlone(event: KeyboardEvent): boolean {
  return event.key === "Shift" && !event.metaKey && !event.ctrlKey && !event.altKey;
}

function onKeyDown(event: KeyboardEvent): void {
  if (!isShiftAlone(event)) {
    hideShiftOverlay();
    return;
  }
  if (event.repeat || isTyping(event.target) || isDialogOpen() || isRecordingShortcut()) {
    return;
  }
  clearTimeout(revealTimer);
  revealTimer = setTimeout(overlay.open, REVEAL_DELAY_MS);
}

function onKeyUp(event: KeyboardEvent): void {
  if (event.key === "Shift") {
    hideShiftOverlay();
  }
}

/** Starts listening. Returns the function that stops. */
export function startShiftOverlay(): () => void {
  window.addEventListener("keydown", onKeyDown, true);
  window.addEventListener("keyup", onKeyUp, true);
  window.addEventListener("blur", hideShiftOverlay);
  return () => {
    window.removeEventListener("keydown", onKeyDown, true);
    window.removeEventListener("keyup", onKeyUp, true);
    window.removeEventListener("blur", hideShiftOverlay);
    hideShiftOverlay();
  };
}
