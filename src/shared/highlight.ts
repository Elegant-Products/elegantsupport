/**
 * Where a search's words appear in a text, so the dashboard's search and the
 * help centre's results mark the same words the same way.
 */

/** Where each query word (2+ characters) appears, sorted, with overlaps merged. */
export function matchRanges(text: string, query: string): Array<[number, number]> {
  const lower = text.toLowerCase();
  const words = query
    .toLowerCase()
    .split(/\s+/)
    .filter((word) => word.length >= 2);

  const found: Array<[number, number]> = [];
  for (const word of words) {
    let index = lower.indexOf(word);
    while (index !== -1) {
      found.push([index, index + word.length]);
      index = lower.indexOf(word, index + word.length);
    }
  }
  found.sort((a, b) => a[0] - b[0]);

  const merged: Array<[number, number]> = [];
  for (const range of found) {
    const last = merged[merged.length - 1];
    if (last && range[0] <= last[1]) {
      last[1] = Math.max(last[1], range[1]);
    } else {
      merged.push([range[0], range[1]]);
    }
  }
  return merged;
}
