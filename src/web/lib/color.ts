/** Colour helpers for the customer-facing brand colour (#rrggbb). */

const HEX_PATTERN = /^#[0-9a-f]{6}$/;
const SHORT_HEX_PATTERN = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/;
const WHITE = "#ffffff";

/** Accepts "2563a8", "#2563A8" or "#25a" and returns "#2563a8", or null if it isn't a colour. */
export function normaliseHex(value: string): string | null {
  let hex = value.trim().toLowerCase();
  if (!hex.startsWith("#")) {
    hex = `#${hex}`;
  }
  const short = SHORT_HEX_PATTERN.exec(hex);
  if (short) {
    hex = `#${short[1]}${short[1]}${short[2]}${short[2]}${short[3]}${short[3]}`;
  }
  return HEX_PATTERN.test(hex) ? hex : null;
}

/** WCAG relative luminance of a #rrggbb colour. */
function luminance(hex: string): number {
  const linear: number[] = [];
  for (const start of [1, 3, 5]) {
    const channel = parseInt(hex.slice(start, start + 2), 16) / 255;
    linear.push(channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4);
  }
  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
}

/** WCAG contrast ratio between two #rrggbb colours, from 1 to 21. */
function contrastRatio(first: string, second: string): number {
  const lighter = Math.max(luminance(first), luminance(second));
  const darker = Math.min(luminance(first), luminance(second));
  return (lighter + 0.05) / (darker + 0.05);
}

/** White text on buttons and headers needs at least 4.5:1 (WCAG AA). */
const MIN_CONTRAST = 4.5;
/** How much darker each try in readableShade gets. */
const DARKEN_STEP = 0.03;

export function readableWithWhiteText(hex: string): boolean {
  return contrastRatio(hex, WHITE) >= MIN_CONTRAST;
}

/** Mixes a colour toward black. `amount` 0 keeps it, 1 is black. */
function darken(hex: string, amount: number): string {
  let result = "#";
  for (const start of [1, 3, 5]) {
    const channel = Math.round(parseInt(hex.slice(start, start + 2), 16) * (1 - amount));
    result += channel.toString(16).padStart(2, "0");
  }
  return result;
}

/** The closest darker shade of a colour that white text reads well on. */
export function readableShade(hex: string): string {
  let amount = 0;
  let shade = hex;
  while (!readableWithWhiteText(shade) && amount < 1) {
    amount += DARKEN_STEP;
    shade = darken(hex, amount);
  }
  return shade;
}

/** The hex value of a palette colour from tokens.css, e.g. tokenColor("ocean") → "#1f5fa8". */
export function tokenColor(name: string): string | null {
  const value = getComputedStyle(document.documentElement).getPropertyValue(`--es-${name}`);
  return normaliseHex(value);
}
