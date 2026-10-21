import type { AccentTheme, AgentPreferences, ColorScheme } from "../../shared/types";

/**
 * Applies an agent's appearance: an accent colour from the palette and light,
 * dark or system colours. Sets data-accent and data-scheme on <html>;
 * tokens.css does the rest.
 *
 * The choice is also kept in this browser, so the right colours show before
 * the agent's saved preferences load and there is no flash on page load.
 */

/** The palette, in the order the picker shows it. Each has a --es-<name> token. */
export const accentThemes: AccentTheme[] = ["claret", "red", "orange", "amber", "green", "teal", "ocean", "indigo", "plum", "pink", "brown", "graphite"];

/** The part of an agent's preferences that colours the dashboard. */
export type Appearance = Pick<AgentPreferences, "accent" | "scheme">;

export const defaultAppearance: Appearance = { accent: "claret", scheme: "system" };

const STORAGE_KEY = "es-appearance";
const darkQuery = window.matchMedia("(prefers-color-scheme: dark)");
let current: Appearance = defaultAppearance;

/** What "Match system" means right now: light or dark. */
export function resolveScheme(scheme: ColorScheme): "light" | "dark" {
  if (scheme === "system") {
    return darkQuery.matches ? "dark" : "light";
  }
  return scheme;
}

function paint(): void {
  const root = document.documentElement;
  root.dataset.accent = current.accent;
  root.dataset.scheme = resolveScheme(current.scheme);
}

export function applyAppearance(appearance: Appearance): void {
  current = { accent: appearance.accent, scheme: appearance.scheme };
  paint();
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(current));
  } catch {
    // Storage can be blocked in private windows; the colours still apply for this visit.
  }
}

function readAccent(value: unknown): AccentTheme {
  return accentThemes.find((theme) => theme === value) ?? defaultAppearance.accent;
}

function readScheme(value: unknown): ColorScheme {
  if (value === "light" || value === "dark") {
    return value;
  }
  return "system";
}

function readStoredAppearance(): Appearance {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return defaultAppearance;
    }
    const parsed = JSON.parse(raw) as Partial<Appearance>;
    return { accent: readAccent(parsed.accent), scheme: readScheme(parsed.scheme) };
  } catch {
    return defaultAppearance;
  }
}

/** Runs once before the app renders. */
export function startTheme(): void {
  current = readStoredAppearance();
  paint();
  // "Match system" follows the operating system when it switches between light and dark.
  darkQuery.addEventListener("change", paint);
}
