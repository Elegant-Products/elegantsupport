/**
 * Keyboard combos as strings: lowercase, joined by "+", modifiers first in the
 * order mod, alt, shift, then the key ("mod+shift+k", "alt+arrowdown", "/").
 * `mod` is Cmd on a Mac and Ctrl elsewhere.
 *
 * Keys come from KeyboardEvent.code, not event.key, so Option on a Mac,
 * Shift with a digit and non-Latin keyboard layouts all give the same combo.
 */

/** The modifiers held for a combo. `mod` is Cmd on a Mac and Ctrl elsewhere. */
export interface Modifiers {
  mod: boolean;
  alt: boolean;
  shift: boolean;
}

export interface ParsedCombo extends Modifiers {
  key: string;
}

const MODIFIER_ORDER = ["mod", "alt", "shift"] as const;

/** Codes that are not a letter, digit or function key. Tab is left out so focus moves stay safe. */
const NAMED_CODES: Record<string, string> = {
  Slash: "/",
  Comma: ",",
  Period: ".",
  Semicolon: ";",
  Quote: "'",
  BracketLeft: "[",
  BracketRight: "]",
  Backslash: "\\",
  Minus: "-",
  Equal: "=",
  Backquote: "`",
  Enter: "enter",
  NumpadEnter: "enter",
  Escape: "escape",
  Space: "space",
  Backspace: "backspace",
  Delete: "delete",
  ArrowUp: "arrowup",
  ArrowDown: "arrowdown",
  ArrowLeft: "arrowleft",
  ArrowRight: "arrowright",
  Home: "home",
  End: "end",
  PageUp: "pageup",
  PageDown: "pagedown",
};

const NAMED_KEYS = new Set(Object.values(NAMED_CODES));

/** Keys that may be bound without a modifier. */
const KEYS_ALLOWED_ALONE = new Set(["escape", "enter", "/", "arrowup", "arrowdown", "arrowleft", "arrowright"]);

/** Combos the browser keeps for itself (copy, new tab, reload…). */
const BROWSER_RESERVED = new Set([
  "mod+c",
  "mod+v",
  "mod+x",
  "mod+a",
  "mod+z",
  "mod+shift+z",
  "mod+t",
  "mod+w",
  "mod+r",
  "mod+l",
  "mod+n",
  "mod+q",
  "mod+p",
  "mod+f",
  "mod+shift+t",
  "mod+shift+n",
  "mod+shift+w",
  "mod+shift+i",
  "mod+shift+j",
  "f5",
  "f11",
  "f12",
]);

let macCache: boolean | null = null;

/** Cmd or Ctrl? Read once from the browser. */
export function isMac(): boolean {
  if (macCache === null) {
    const browser = navigator as Navigator & { userAgentData?: { platform: string } };
    const platform = browser.userAgentData?.platform ?? navigator.platform;
    macCache = /mac/i.test(platform);
  }
  return macCache;
}

function isFunctionKey(key: string): boolean {
  return /^f([1-9]|1[0-2])$/.test(key);
}

export function isKnownKey(key: string): boolean {
  return /^[a-z0-9]$/.test(key) || isFunctionKey(key) || NAMED_KEYS.has(key);
}

/** "KeyA" → "a", "Digit1" → "1", "F5" → "f5", "Slash" → "/". Null for keys shortcuts don't use. */
export function keyFromCode(code: string): string | null {
  if (/^Key[A-Z]$/.test(code)) {
    return code.slice(3).toLowerCase();
  }
  if (/^Digit[0-9]$/.test(code)) {
    return code.slice(5);
  }
  if (/^F([1-9]|1[0-2])$/.test(code)) {
    return code.toLowerCase();
  }
  return NAMED_CODES[code] ?? null;
}

export function isModifierCode(code: string): boolean {
  return /^(Shift|Control|Alt|Meta|OS)(Left|Right)?$/.test(code);
}

/** The modifiers held during a keyboard event, in our terms. */
export function modifiersFromEvent(event: KeyboardEvent): Modifiers {
  const mod = isMac() ? event.metaKey : event.ctrlKey;
  return { mod, alt: event.altKey, shift: event.shiftKey };
}

/**
 * The combo a key press makes, or null for a lone modifier, an unknown key,
 * or the other platform's command key (Ctrl on a Mac, the Windows key elsewhere).
 */
export function comboFromEvent(event: KeyboardEvent): string | null {
  const key = keyFromCode(event.code);
  if (key === null) {
    return null;
  }
  const otherCommandKey = isMac() ? event.ctrlKey : event.metaKey;
  if (otherCommandKey) {
    return null;
  }
  return buildCombo({ ...modifiersFromEvent(event), key });
}

export function buildCombo(parsed: ParsedCombo): string {
  const parts: string[] = [];
  if (parsed.mod) {
    parts.push("mod");
  }
  if (parsed.alt) {
    parts.push("alt");
  }
  if (parsed.shift) {
    parts.push("shift");
  }
  parts.push(parsed.key);
  return parts.join("+");
}

/** Reads a combo string. Null when it isn't one we could have built. */
export function parseCombo(combo: string): ParsedCombo | null {
  const parts = combo.split("+");
  const key = parts[parts.length - 1];
  if (!isKnownKey(key)) {
    return null;
  }
  const parsed: ParsedCombo = { mod: false, alt: false, shift: false, key };
  let nextAllowed = 0;
  for (const part of parts.slice(0, -1)) {
    const position = MODIFIER_ORDER.findIndex((modifier) => modifier === part);
    if (position < nextAllowed) {
      return null;
    }
    parsed[MODIFIER_ORDER[position]] = true;
    nextAllowed = position + 1;
  }
  return parsed;
}

export function hasModifier(modifiers: Modifiers): boolean {
  return modifiers.mod || modifiers.alt || modifiers.shift;
}

export type ComboCheck = "ok" | "invalid" | "needsModifier" | "reserved";

/** Whether an agent may bind this combo. */
export function checkCombo(combo: string): ComboCheck {
  const parsed = parseCombo(combo);
  if (!parsed) {
    return "invalid";
  }
  const allowedAlone = KEYS_ALLOWED_ALONE.has(parsed.key) || isFunctionKey(parsed.key);
  if (!hasModifier(parsed) && !allowedAlone) {
    return "needsModifier";
  }
  if (BROWSER_RESERVED.has(combo)) {
    return "reserved";
  }
  return "ok";
}

/** The key of a Shift+key combo ("shift+i" → "i"), which the Shift overlay shows. Null for any other combo. */
export function shiftOverlayKey(combo: string | undefined): string | null {
  if (!combo) {
    return null;
  }
  const parsed = parseCombo(combo);
  if (!parsed || !parsed.shift || parsed.mod || parsed.alt) {
    return null;
  }
  return parsed.key;
}
