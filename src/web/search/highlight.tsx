import type { ReactNode } from "react";
import { matchRanges } from "../../shared/highlight";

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
