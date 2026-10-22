import type { Extensions } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Image from "@tiptap/extension-image";

/**
 * What each kind of rich text may hold. The editor and FormattedText build
 * from the same lists, so text written in one always reads back in the other.
 */

const LINK_OPTIONS = { openOnClick: false, autolink: true, defaultProtocol: "https" };

/** Articles: headings, lists, quotes, code and images. */
export function articleFormatting(): Extensions {
  return [
    StarterKit.configure({
      heading: { levels: [2, 3] },
      // Markdown has no underline, so it would be lost on save.
      underline: false,
      link: LINK_OPTIONS,
    }),
    Image,
  ];
}

/** Short text like an email signature: lines of text with bold, italic, strikethrough and links. */
export function compactFormatting(): Extensions {
  return [
    StarterKit.configure({
      heading: false,
      bulletList: false,
      orderedList: false,
      listItem: false,
      listKeymap: false,
      blockquote: false,
      code: false,
      codeBlock: false,
      horizontalRule: false,
      underline: false,
      link: LINK_OPTIONS,
    }),
  ];
}
