import { createContext, use, useMemo, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { MarkdownManager } from "@tiptap/markdown";
import type { JSONContent } from "@tiptap/react";
import { MediaViewer, type ViewerItem } from "../components/media-viewer";
import { articleExtensions } from "../components/rich-text-extensions";

/**
 * An article's Markdown on the help centre. It is read with the editor's own
 * extensions, so it shows exactly what the author wrote, and built from React
 * elements, never from an HTML string. Headings get ids for the table of contents.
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

let markdownManager: MarkdownManager | null = null;

function manager(): MarkdownManager {
  if (!markdownManager) {
    markdownManager = new MarkdownManager({ extensions: articleExtensions() });
  }
  return markdownManager;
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
  const base =
    text
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "section";
  let id = base;
  let count = 2;
  while (used.has(id)) {
    id = `${base}-${count}`;
    count += 1;
  }
  used.add(id);
  return id;
}

/** Parses the Markdown and gives every top-level heading an id. */
export function parseArticle(markdown: string): ParsedArticle {
  const doc = manager().parse(markdown);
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

function wrapInMark(content: ReactNode, mark: { type: string; attrs?: Record<string, unknown> }): ReactNode {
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

function renderText(node: JSONContent): ReactNode {
  let content: ReactNode = node.text ?? "";
  for (const mark of node.marks ?? []) {
    content = wrapInMark(content, mark);
  }
  return content;
}

function renderChildren(node: JSONContent): ReactNode[] {
  const children: ReactNode[] = [];
  let index = 0;
  for (const child of node.content ?? []) {
    children.push(<ArticleNode key={index} node={child} />);
    index += 1;
  }
  return children;
}

function ArticleNode({ node }: { node: JSONContent }): ReactNode {
  const children = renderChildren(node);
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
    case "horizontalRule":
      return <hr />;
    case "hardBreak":
      return <br />;
    case "image":
      return <ArticleImage node={node} />;
    default:
      return <>{children}</>;
  }
}

// ---------- Images open in the viewer ----------

interface ArticleImages {
  /** The article's image nodes, in reading order; an image's place here is its place in the viewer. */
  nodes: JSONContent[];
  open: (index: number) => void;
}

const ArticleImagesContext = createContext<ArticleImages | null>(null);

/** Every image in the article, in reading order. */
function imageNodesOf(node: JSONContent): JSONContent[] {
  const images: JSONContent[] = [];
  if (node.type === "image") {
    images.push(node);
  }
  for (const child of node.content ?? []) {
    images.push(...imageNodesOf(child));
  }
  return images;
}

function viewerItemsOf(imageNodes: JSONContent[]): ViewerItem[] {
  const items: ViewerItem[] = [];
  for (const node of imageNodes) {
    items.push({ kind: "image", src: node.attrs?.src ?? "", alt: node.attrs?.alt ?? "" });
  }
  return items;
}

/** An image in the article. A click, Enter or Space opens it in the viewer, which moves through the article's other images. */
function ArticleImage({ node }: { node: JSONContent }) {
  const { t } = useTranslation();
  const images = use(ArticleImagesContext);
  const alt: string = node.attrs?.alt ?? "";
  let label = t("viewer.openUntitledImage");
  if (alt.trim() !== "") {
    label = t("viewer.openImage", { alt });
  }
  return (
    <button
      type="button"
      aria-label={label}
      onClick={() => images?.open(images.nodes.indexOf(node))}
      className="block max-w-full cursor-zoom-in rounded-control"
    >
      <img src={node.attrs?.src} alt={alt} loading="lazy" />
    </button>
  );
}

/** The article's text, in the app's formatted-text style. Its images open in the viewer. */
export function ArticleBody({ doc }: { doc: JSONContent }) {
  const [openIndex, setOpenIndex] = useState<number | null>(null);
  const nodes = useMemo(() => imageNodesOf(doc), [doc]);
  const images: ArticleImages = { nodes, open: setOpenIndex };
  return (
    <ArticleImagesContext value={images}>
      <div className="es-prose">
        <ArticleNode node={doc} />
      </div>
      <MediaViewer items={viewerItemsOf(nodes)} index={openIndex} onIndexChange={setOpenIndex} onClose={() => setOpenIndex(null)} />
    </ArticleImagesContext>
  );
}
