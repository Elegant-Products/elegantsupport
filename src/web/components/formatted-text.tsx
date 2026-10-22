import type { ReactNode } from "react";
import { resolveExtensions, type JSONContent } from "@tiptap/react";
import { MarkdownManager } from "@tiptap/markdown";
import { cx } from "../lib/cx";
import { compactExtensions } from "./rich-text-extensions";

/**
 * Shows short Markdown written in the compact editor (an email signature):
 * lines of text with bold, italic, strikethrough and links. It builds React
 * elements from the parsed text, never HTML, and only links to web and mail
 * addresses.
 */

let parser: MarkdownManager | null = null;

/** The editor's own Markdown reader, made the first time it's needed. */
function parse(markdown: string): JSONContent {
  if (!parser) {
    parser = new MarkdownManager({ extensions: resolveExtensions(compactExtensions()) });
  }
  return parser.parse(markdown);
}

const SAFE_LINK = /^(https?:|mailto:)/i;

function withMark(content: ReactNode, mark: { type: string; attrs?: Record<string, unknown> }, key: number): ReactNode {
  if (mark.type === "bold") {
    return <strong key={key}>{content}</strong>;
  }
  if (mark.type === "italic") {
    return <em key={key}>{content}</em>;
  }
  if (mark.type === "strike") {
    return <s key={key}>{content}</s>;
  }
  const href = String(mark.attrs?.href ?? "");
  if (mark.type === "link" && SAFE_LINK.test(href)) {
    return (
      <a key={key} href={href} target="_blank" rel="noreferrer noopener" className="text-brand-ink underline">
        {content}
      </a>
    );
  }
  return content;
}

function renderInline(node: JSONContent, key: number): ReactNode {
  if (node.type === "hardBreak") {
    return <br key={key} />;
  }
  let content: ReactNode = node.text ?? "";
  for (const mark of node.marks ?? []) {
    content = withMark(content, mark, key);
  }
  return <span key={key}>{content}</span>;
}

function renderParagraph(paragraph: JSONContent, key: number): ReactNode {
  const parts: ReactNode[] = [];
  let index = 0;
  for (const child of paragraph.content ?? []) {
    parts.push(renderInline(child, index));
    index += 1;
  }
  return <p key={key}>{parts}</p>;
}

export function FormattedText({ markdown, className }: { markdown: string; className?: string }) {
  const paragraphs: ReactNode[] = [];
  let index = 0;
  for (const paragraph of parse(markdown).content ?? []) {
    paragraphs.push(renderParagraph(paragraph, index));
    index += 1;
  }
  return <div className={cx("flex flex-col gap-2", className)}>{paragraphs}</div>;
}

function textOfParagraph(paragraph: JSONContent): string[] {
  const lines: string[] = [];
  let line = "";
  for (const child of paragraph.content ?? []) {
    if (child.type === "hardBreak") {
      lines.push(line);
      line = "";
    } else {
      line += child.text ?? "";
    }
  }
  lines.push(line);
  return lines;
}

/** The text on one line, its lines joined with " · ", for a one-line preview. */
export function plainTextOf(markdown: string): string {
  const lines: string[] = [];
  for (const paragraph of parse(markdown).content ?? []) {
    for (const line of textOfParagraph(paragraph)) {
      if (line.trim() !== "") {
        lines.push(line.trim());
      }
    }
  }
  return lines.join(" · ");
}
