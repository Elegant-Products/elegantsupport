import type { ReactNode } from "react";
import { splitLinks, splitMarkdownLinks } from "../../shared/links";

interface LinkedTextProps {
  text: string;
  linkClassName: string;
  markdownLinks: boolean;
}

/**
 * Plain text someone wrote, with its web and email addresses as links that
 * open in a new tab. It builds React elements, never HTML. `linkClassName`
 * is the look of a link on the surface it sits on. `markdownLinks` also reads
 * [label](address), for text our own side wrote; hovering shows the address.
 */
export function LinkedText({ text, linkClassName, markdownLinks }: LinkedTextProps) {
  const pieces = markdownLinks ? splitMarkdownLinks(text) : splitLinks(text);
  const parts: ReactNode[] = [];
  for (const piece of pieces) {
    if (piece.href === null) {
      parts.push(piece.text);
    } else {
      parts.push(
        <a key={parts.length} href={piece.href} title={piece.href} target="_blank" rel="noreferrer noopener" className={linkClassName}>
          {piece.text}
        </a>,
      );
    }
  }
  return <>{parts}</>;
}
