import type { Extensions } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Image from "@tiptap/extension-image";
import { TableKit } from "@tiptap/extension-table";
import { youtubeIdOf, youtubePosterUrl } from "../../shared/videos";

/**
 * What each kind of rich text may hold. The editor writes with these lists
 * and the readers (the help centre's article body, FormattedText) read with
 * the same ones, so what the author saw is what everyone else sees.
 */

const LINK_OPTIONS = { openOnClick: false, autolink: true, defaultProtocol: "https" };

/** Images, and videos: an image whose address is a YouTube video's shows as that video's picture with a play button. */
const ImageOrVideo = Image.extend({
  parseHTML() {
    const readVideo = (element: HTMLElement) => ({
      src: element.getAttribute("data-video-address"),
      alt: element.getAttribute("data-video-title") ?? "",
    });
    // The video first, so copying one inside the editor never pastes its picture instead.
    return [{ tag: "div[data-video-address]", getAttrs: readVideo }, ...(this.parent?.() ?? [])];
  },
  renderHTML(props) {
    const { src, alt } = props.node.attrs;
    const youtubeId = youtubeIdOf(src);
    if (youtubeId === null) {
      return this.parent?.(props) ?? ["img", props.HTMLAttributes];
    }
    return [
      "div",
      { class: "es-video", "data-video-address": src, "data-video-title": alt ?? "" },
      ["img", { src: youtubePosterUrl(youtubeId), alt: alt ?? "" }],
    ];
  },
});

/** Articles: headings (h2, h3), lists, bold, italic, code, quotes, links, tables, images and videos. */
export function articleExtensions(): Extensions {
  return [
    StarterKit.configure({
      heading: { levels: [2, 3] },
      // Markdown has no underline, so it would be lost on save.
      underline: false,
      link: LINK_OPTIONS,
    }),
    ImageOrVideo,
    // Markdown tables have no column widths, so dragging one would be lost on save.
    TableKit.configure({ table: { resizable: false } }),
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
