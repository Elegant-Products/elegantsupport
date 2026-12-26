import { tablesAsText } from "./markdown";

/**
 * Search rules the mock and the Worker share: at least 2 characters, at most
 * five results in each group, and excerpts of about 120 characters around the
 * first match.
 */

export const SEARCH_MIN_LENGTH = 2;
export const SEARCH_RESULTS_PER_GROUP = 5;

const EXCERPT_LENGTH = 120;

/** Markdown without its symbols, so excerpts read as sentences. */
export function plainText(markdown: string): string {
  return tablesAsText(markdown)
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/[#*_`>]/g, "");
}

/** About 120 characters with the first match in the middle, and "…" where the text was cut. */
export function excerptAround(text: string, needle: string): string {
  const flat = text.replace(/\s+/g, " ").trim();
  if (flat.length <= EXCERPT_LENGTH) {
    return flat;
  }
  const matchAt = Math.max(0, flat.toLowerCase().indexOf(needle));
  const room = Math.floor((EXCERPT_LENGTH - needle.length) / 2);
  const end = Math.min(flat.length, Math.max(0, matchAt - room) + EXCERPT_LENGTH);
  const start = Math.max(0, end - EXCERPT_LENGTH);

  let excerpt = flat.slice(start, end).trim();
  if (start > 0) {
    excerpt = `…${excerpt}`;
  }
  if (end < flat.length) {
    excerpt = `${excerpt}…`;
  }
  return excerpt;
}
