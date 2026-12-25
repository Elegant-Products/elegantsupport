import type { AccentTheme, AgentPreferences, ColorScheme } from "../../shared/types";
import { mobileApp } from "../lib/native-app";
import { readStored, writeStored } from "../lib/storage";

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

const defaultAppearance: Appearance = { accent: "claret", scheme: "system" };

const STORAGE_KEY = "es-appearance";
const darkQuery = window.matchMedia("(prefers-color-scheme: dark)");
let current: Appearance = defaultAppearance;

/** True when the operating system is in dark mode. */
export function systemPrefersDark(): boolean {
  return darkQuery.matches;
}

/** Calls `listener` whenever the operating system switches between light and dark. Returns the function that stops. */
export function subscribeToSystemScheme(listener: () => void): () => void {
  darkQuery.addEventListener("change", listener);
  return () => darkQuery.removeEventListener("change", listener);
}

/** What "Match system" means right now: light or dark. */
export function resolveScheme(scheme: ColorScheme): "light" | "dark" {
  if (scheme === "system") {
    return systemPrefersDark() ? "dark" : "light";
  }
  return scheme;
}

function paint(): void {
  const root = document.documentElement;
  const scheme = resolveScheme(current.scheme);
  root.dataset.accent = current.accent;
  root.dataset.scheme = scheme;
  mobileApp?.setScheme(scheme);
}

export function applyAppearance(appearance: Appearance): void {
  current = { accent: appearance.accent, scheme: appearance.scheme };
  paint();
  writeStored(STORAGE_KEY, JSON.stringify(current));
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
  const raw = readStored(STORAGE_KEY);
  if (!raw) {
    return defaultAppearance;
  }
  try {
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
  subscribeToSystemScheme(paint);
}
