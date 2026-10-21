/**
 * When shortcuts stay quiet: while the agent types, while a dialog is open,
 * and while they record a new shortcut in Settings.
 */

const TYPING_ROLES = new Set(["combobox", "listbox", "textbox"]);

/** True when the key press belongs to a field: an input, a text area, a select or editable text. */
export function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  if (target.isContentEditable) {
    return true;
  }
  const tag = target.tagName;
  if (tag === "TEXTAREA" || tag === "SELECT") {
    return true;
  }
  if (tag === "INPUT") {
    const type = (target as HTMLInputElement).type;
    return type !== "checkbox" && type !== "radio" && type !== "button" && type !== "submit";
  }
  const role = target.getAttribute("role");
  return role !== null && TYPING_ROLES.has(role);
}

/** True while a <dialog> is open: a modal, or the command palette. */
export function isDialogOpen(): boolean {
  return document.querySelector("dialog[open]") !== null;
}

let recording = false;

/** Settings → Keyboard shortcuts sets this while it listens for a new combo, so no action fires. */
export function setRecordingShortcut(value: boolean): void {
  recording = value;
}

export function isRecordingShortcut(): boolean {
  return recording;
}
