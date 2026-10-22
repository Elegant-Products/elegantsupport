import type { Extensions } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Image from "@tiptap/extension-image";

/**
 * What each kind of rich text may hold. The editor writes with these lists
 * and the readers (the help centre's article body, FormattedText) read with
 * the same ones, so what the author saw is what everyone else sees.
 */

const LINK_OPTIONS = { openOnClick: false, autolink: true, defaultProtocol: "https" };

/** Articles: headings (h2, h3), lists, bold, italic, code, quotes, links and images. */
export function articleExtensions(): Extensions {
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
export function compactExtensions(): Extensions {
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
