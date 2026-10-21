import type { ReactNode } from "react";

/**
 * Text with each word of the query marked. Built from React nodes, so text
 * from tickets and emails is never treated as HTML.
 */
export function Highlight({ text, query }: { text: string; query: string }) {
  const ranges = matchRanges(text, query);
  if (ranges.length === 0) {
    return <>{text}</>;
  }

  const parts: ReactNode[] = [];
  let position = 0;
  for (const [start, end] of ranges) {
    if (start > position) {
      parts.push(text.slice(position, start));
    }
    parts.push(
      <mark key={start} className="rounded-sm bg-brand-100 text-ink">
        {text.slice(start, end)}
      </mark>,
    );
    position = end;
  }
  if (position < text.length) {
    parts.push(text.slice(position));
  }
  return <>{parts}</>;
}

/** Where each query word (2+ characters) appears, sorted, with overlaps merged. */
function matchRanges(text: string, query: string): Array<[number, number]> {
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
