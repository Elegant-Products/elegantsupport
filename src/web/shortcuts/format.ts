import i18n from "../i18n";
import { isMac, parseCombo, type ParsedCombo } from "./combo";

/**
 * How a combo reads on screen. A Mac shows symbols with no separator (⌘⇧K);
 * Windows and Linux show words joined by "+" (Ctrl+Shift+K). Called while a
 * component renders, so the words follow the current language.
 */

const ARROWS: Record<string, string> = { arrowup: "↑", arrowdown: "↓", arrowleft: "←", arrowright: "→" };
const MAC_SYMBOLS: Record<string, string> = { enter: "↩", backspace: "⌫", delete: "⌦" };
const WORD_KEYS = new Set(["enter", "escape", "space", "backspace", "delete", "home", "end", "pageup", "pagedown"]);

function keyLabel(key: string): string {
  if (ARROWS[key]) {
    return ARROWS[key];
  }
  if (isMac() && MAC_SYMBOLS[key]) {
    return MAC_SYMBOLS[key];
  }
  if (WORD_KEYS.has(key)) {
    return i18n.t(`shortcuts:keys.${key}`);
  }
  return key.toUpperCase();
}

/** Labels for the modifiers alone; also the live preview while recording a shortcut. */
export function modifierLabels(modifiers: Omit<ParsedCombo, "key">): string[] {
  const labels: string[] = [];
  const mac = isMac();
  if (modifiers.mod) {
    labels.push(mac ? "⌘" : i18n.t("shortcuts:keys.ctrl"));
  }
  if (modifiers.alt) {
    labels.push(mac ? "⌥" : i18n.t("shortcuts:keys.alt"));
  }
  if (modifiers.shift) {
    labels.push(mac ? "⇧" : i18n.t("shortcuts:keys.shift"));
  }
  return labels;
}

/** One label per key: ["⌘", "K"] or ["Ctrl", "K"]. Empty for a combo that can't be read. */
export function comboLabels(combo: string): string[] {
  const parsed = parseCombo(combo);
  if (!parsed) {
    return [];
  }
  return [...modifierLabels(parsed), keyLabel(parsed.key)];
}

/** The whole combo as one string: "⌘⇧K" or "Ctrl+Shift+K". */
export function formatCombo(combo: string): string {
  const separator = isMac() ? "" : "+";
  return comboLabels(combo).join(separator);
}

/** The key alone, as the Shift overlay shows it: "I", "/", "↓". */
export function formatKey(key: string): string {
  return keyLabel(key);
}
