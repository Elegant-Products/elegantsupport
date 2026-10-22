import { normaliseHex } from "./color";

/** The hex value of a palette colour from tokens.css, e.g. tokenColor("ocean") → "#1f5fa8". */
export function tokenColor(name: string): string | null {
  const value = getComputedStyle(document.documentElement).getPropertyValue(`--es-${name}`);
  return normaliseHex(value);
}
