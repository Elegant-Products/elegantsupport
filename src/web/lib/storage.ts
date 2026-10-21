/**
 * Small things this browser remembers between visits, in localStorage.
 * Storage can be blocked (private windows, strict privacy settings): reading
 * then gives null and writing does nothing, so callers fall back to defaults.
 */

export function readStored(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function writeStored(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Blocked storage only means the value is forgotten on reload.
  }
}
