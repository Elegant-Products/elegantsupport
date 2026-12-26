import type { ReactNode } from "react";
import { splitLinks } from "../../shared/links";

/**
 * Plain text someone wrote, with its web and email addresses as links that
 * open in a new tab. It builds React elements, never HTML. `linkClassName`
 * is the look of a link on the surface it sits on.
 */
export function LinkedText({ text, linkClassName }: { text: string; linkClassName: string }) {
  const parts: ReactNode[] = [];
  for (const piece of splitLinks(text)) {
    if (piece.href === null) {
      parts.push(piece.text);
    } else {
      parts.push(
        <a key={parts.length} href={piece.href} target="_blank" rel="noreferrer noopener" className={linkClassName}>
          {piece.text}
        </a>,
      );
    }
  }
  return <>{parts}</>;
}
