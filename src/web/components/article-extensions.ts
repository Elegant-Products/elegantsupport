import StarterKit from "@tiptap/starter-kit";
import Image from "@tiptap/extension-image";
import type { AnyExtension } from "@tiptap/react";

/**
 * What an article can hold: headings (h2, h3), lists, bold, italic, code,
 * quotes, links and images. The editor writes with these and the help
 * centre reads with the same ones, so a published article shows exactly
 * what its author saw.
 */
export function articleExtensions(): AnyExtension[] {
  return [
    StarterKit.configure({
      heading: { levels: [2, 3] },
      // Markdown has no underline, so it would be lost on save.
      underline: false,
      link: { openOnClick: false, autolink: true, defaultProtocol: "https" },
    }),
    Image,
  ];
}
