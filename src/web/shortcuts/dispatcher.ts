import type { Bindings } from "./bindings";
import { comboFromEvent } from "./combo";
import { isDialogOpen, isRecordingShortcut, isTyping } from "./guards";
import { hasShortcutHandler, runShortcutAction } from "./handlers";
import { hideShiftOverlay } from "./overlay";

/**
 * The one keydown listener behind every shortcut. It runs in the capture
 * phase, turns the key press into a combo, finds the action bound to it and
 * runs that action's handler. Nothing else in the app listens for shortcut
 * keys, so rebinding an action frees its old combo everywhere.
 */

const SEARCH_ACTION = "global.search";

/** Combo → action id, for the agent's current bindings. */
let actionByCombo = new Map<string, string>();

export function setActiveBindings(bindings: Bindings): void {
  const next = new Map<string, string>();
  for (const [actionId, combo] of Object.entries(bindings)) {
    next.set(combo, actionId);
  }
  actionByCombo = next;
}

/** While typing, only combos with Cmd/Ctrl, and Escape, still count. */
function allowedWhileTyping(combo: string): boolean {
  return combo.startsWith("mod+") || combo === "escape";
}

/** While a dialog is open, only Escape and the palette's own toggle still count. */
function allowedInDialog(combo: string, actionId: string): boolean {
  return combo === "escape" || actionId === SEARCH_ACTION;
}

function onKeyDown(event: KeyboardEvent): void {
  if (event.repeat || event.isComposing || isRecordingShortcut()) {
    return;
  }
  const combo = comboFromEvent(event);
  if (combo === null) {
    return;
  }
  const actionId = actionByCombo.get(combo);
  if (actionId === undefined) {
    return;
  }
  if (isTyping(event.target) && !allowedWhileTyping(combo)) {
    return;
  }
  if (isDialogOpen() && !allowedInDialog(combo, actionId)) {
    return;
  }
  if (!hasShortcutHandler(actionId)) {
    return;
  }
  event.preventDefault();
  event.stopPropagation();
  hideShiftOverlay();
  runShortcutAction(actionId);
}

/** Starts listening. Returns the function that stops. */
export function startShortcutDispatcher(): () => void {
  window.addEventListener("keydown", onKeyDown, true);
  return () => window.removeEventListener("keydown", onKeyDown, true);
}
