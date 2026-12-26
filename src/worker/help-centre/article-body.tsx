import type { Child } from "hono/jsx";
import type { TFunction } from "i18next";
import type { JSONContent } from "@tiptap/react";
import { parseArticleMarkdown } from "../../web/components/parse-article";
import { youtubeIdOf, youtubePlayerUrl, youtubePosterUrl, youtubeWatchUrl } from "../../shared/videos";
import { firstFreeSlug, slugFrom } from "../../shared/slugs";

/**
 * An article's Markdown on the help centre. It is read with the editor's own
 * extensions, so it shows exactly what the author wrote, and built from JSX
 * elements, never from an HTML string, so nothing in an article can inject
 * markup. Headings get ids for the table of contents. Images are buttons that
 * open the viewer (/help-centre/viewer.js), and videos open the player
 * (/help-centre/video.js).
 */

export interface ArticleHeading {
  id: string;
  text: string;
  level: number;
}

export interface ParsedArticle {
  doc: JSONContent;
  headings: ArticleHeading[];
}

function textOf(node: JSONContent): string {
  if (node.text) {
    return node.text;
  }
  let text = "";
  for (const child of node.content ?? []) {
    text += textOf(child);
  }
  return text;
}

/** "Send through SMTP" → "send-through-smtp"; a repeated heading gets -2, -3… */
function uniqueId(text: string, used: Set<string>): string {
  const id = firstFreeSlug(slugFrom(text, "section"), used);
  used.add(id);
  return id;
}

/** Parses the Markdown and gives every top-level heading an id. */
export function parseArticle(markdown: string): ParsedArticle {
  const doc = parseArticleMarkdown(markdown);
  const headings: ArticleHeading[] = [];
  const used = new Set<string>();
  for (const node of doc.content ?? []) {
    if (node.type === "heading") {
      const text = textOf(node);
      const id = uniqueId(text, used);
      node.attrs = { ...node.attrs, id };
      headings.push({ id, text, level: Number(node.attrs.level) });
    }
  }
  return { doc, headings };
}

/** Links go to web pages, email addresses or the page itself; anything else (javascript:…) is dropped. */
function safeHref(href: unknown): string | undefined {
  if (typeof href !== "string") {
    return undefined;
  }
  const allowed = /^(https?:|mailto:|\/|#)/i;
  if (allowed.test(href)) {
    return href;
  }
  return undefined;
}

function wrapInMark(content: Child, mark: { type: string; attrs?: Record<string, unknown> }): Child {
  switch (mark.type) {
    case "bold":
      return <strong>{content}</strong>;
    case "italic":
      return <em>{content}</em>;
    case "strike":
      return <s>{content}</s>;
    case "code":
      return <code>{content}</code>;
    case "link":
      return (
        <a href={safeHref(mark.attrs?.href)} rel="noopener noreferrer">
          {content}
        </a>
      );
    default:
      return content;
  }
}

function renderText(node: JSONContent): Child {
  let content: Child = node.text ?? "";
  for (const mark of node.marks ?? []) {
    content = wrapInMark(content, mark);
  }
  return content;
}

/** Numbers each image in reading order, which is its place in the viewer. */
interface ImageCounter {
  next: number;
  t: TFunction;
}

function renderChildren(node: JSONContent, images: ImageCounter): Child[] {
  const children: Child[] = [];
  for (const child of node.content ?? []) {
    children.push(renderNode(child, images));
  }
  return children;
}

function renderNode(node: JSONContent, images: ImageCounter): Child {
  if (node.type === "image") {
    const youtubeId = youtubeIdOf(node.attrs?.src);
    if (youtubeId !== null) {
      return <ArticleVideo youtubeId={youtubeId} title={String(node.attrs?.alt ?? "").trim()} t={images.t} />;
    }
    const index = images.next;
    images.next += 1;
    return <ArticleImage node={node} index={index} t={images.t} />;
  }
  const children = renderChildren(node, images);
  switch (node.type) {
    case "text":
      return renderText(node);
    case "paragraph":
      return <p>{children}</p>;
    case "heading":
      if (node.attrs?.level === 3) {
        return <h3 id={node.attrs.id}>{children}</h3>;
      }
      return <h2 id={node.attrs?.id}>{children}</h2>;
    case "bulletList":
      return <ul>{children}</ul>;
    case "orderedList":
      return <ol start={node.attrs?.start}>{children}</ol>;
    case "listItem":
      return <li>{children}</li>;
    case "blockquote":
      return <blockquote>{children}</blockquote>;
    case "codeBlock":
      return (
        <pre>
          <code>{textOf(node)}</code>
        </pre>
      );
    case "table":
      // A wide table scrolls sideways on its own, not the page.
      return (
        <div class="es-table" tabindex={0}>
          <table>
            <tbody>{children}</tbody>
          </table>
        </div>
      );
    case "tableRow":
      return <tr>{children}</tr>;
    case "tableHeader":
      return <th style={cellAlignment(node)}>{children}</th>;
    case "tableCell":
      return <td style={cellAlignment(node)}>{children}</td>;
    case "horizontalRule":
      return <hr />;
    case "hardBreak":
      return <br />;
    default:
      return <>{children}</>;
  }
}

/** A column's alignment, from Markdown's |:---:| row. */
function cellAlignment(node: JSONContent): string | undefined {
  const align = node.attrs?.align;
  if (align === "center" || align === "right") {
    return `text-align:${align}`;
  }
  return undefined;
}

/** A video in the article: its picture with a play button, which opens the player. Without JavaScript it opens on YouTube. */
function ArticleVideo({ youtubeId, title, t }: { youtubeId: string; title: string; t: TFunction }) {
  let label = t("article.playUntitledVideo");
  if (title !== "") {
    label = t("article.playVideo", { title });
  }
  return (
    <a
      href={youtubeWatchUrl(youtubeId)}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={label}
      class="es-video"
      data-video-player-url={youtubePlayerUrl(youtubeId)}
      data-video-title-text={title}
    >
      <img src={youtubePosterUrl(youtubeId)} alt="" loading="lazy" />
    </a>
  );
}

/** An image in the article. A click, Enter or Space opens it in the viewer, which moves through the article's other images. */
function ArticleImage({ node, index, t }: { node: JSONContent; index: number; t: TFunction }) {
  const alt: string = node.attrs?.alt ?? "";
  let label = t("article.openUntitledImage");
  if (alt.trim() !== "") {
    label = t("article.openImage", { alt });
  }
  return (
    <button type="button" aria-label={label} data-viewer-index={index} class="block max-w-full cursor-zoom-in rounded-control">
      <img src={node.attrs?.src} alt={alt} loading="lazy" />
    </button>
  );
}

/** The article's text, in the app's formatted-text style. The viewer script finds its images by data-viewer-index. */
export function ArticleBody({ doc, t }: { doc: JSONContent; t: TFunction }) {
  const images: ImageCounter = { next: 0, t };
  return (
    <div class="es-prose" data-viewer-gallery="">
      {renderNode(doc, images)}
    </div>
  );
}
