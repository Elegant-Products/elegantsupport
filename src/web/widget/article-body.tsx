import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { X } from "lucide-react";
import { isWebOrEmailLink } from "../../shared/links";
import type { ArticleNode } from "../../shared/types";

/**
 * An article's text in the widget, in the help centre's formatted-text style. The server
 * has parsed the Markdown; this builds elements from it, never HTML, so nothing in an
 * article can inject markup. A click on an image shows it in full.
 */

interface ArticleImage {
  src: string;
  alt: string;
}

type OpenImage = (image: ArticleImage) => void;

/** The formatted-text style takes its colours from the dashboard's theme; here they are the widget's. */
function proseColours(brandColor: string): CSSProperties {
  return {
    "--es-text": "var(--es-widget-text)",
    "--es-ink": "var(--es-widget-text)",
    "--es-muted": "var(--es-widget-muted)",
    "--es-line": "var(--es-widget-line)",
    "--es-line-strong": "var(--es-widget-field)",
    "--es-surface-sunken": "var(--es-widget-sunken)",
    "--es-brand-ink": brandColor,
    fontSize: "14px",
    overflowWrap: "break-word",
  } as CSSProperties;
}

export function ArticleBody({ body, brandColor }: { body: ArticleNode; brandColor: string }) {
  const [openImage, setOpenImage] = useState<ArticleImage | null>(null);
  return (
    <>
      <div className="es-prose" style={proseColours(brandColor)}>
        {renderChildren(body, setOpenImage)}
      </div>
      {openImage ? <ImageViewer image={openImage} onClose={() => setOpenImage(null)} /> : null}
    </>
  );
}

function renderChildren(node: ArticleNode, onOpenImage: OpenImage): ReactNode[] {
  const children: ReactNode[] = [];
  for (const [index, child] of (node.content ?? []).entries()) {
    children.push(<ArticlePart key={index} node={child} onOpenImage={onOpenImage} />);
  }
  return children;
}

function ArticlePart({ node, onOpenImage }: { node: ArticleNode; onOpenImage: OpenImage }) {
  const children = renderChildren(node, onOpenImage);
  switch (node.type) {
    case "text":
      return <>{renderText(node)}</>;
    case "paragraph":
      return <p>{children}</p>;
    case "heading":
      return node.attrs?.level === 3 ? <h3>{children}</h3> : <h2>{children}</h2>;
    case "bulletList":
      return <ul>{children}</ul>;
    case "orderedList":
      return <ol start={Number(node.attrs?.start ?? 1)}>{children}</ol>;
    case "listItem":
      return <li>{children}</li>;
    case "blockquote":
      return <blockquote>{children}</blockquote>;
    case "codeBlock":
      return (
        <pre>
          <code>{children}</code>
        </pre>
      );
    case "horizontalRule":
      return <hr />;
    case "hardBreak":
      return <br />;
    case "image":
      return <ImageButton image={{ src: String(node.attrs?.src ?? ""), alt: String(node.attrs?.alt ?? "") }} onOpen={onOpenImage} />;
    default:
      return <>{children}</>;
  }
}

function renderText(node: ArticleNode): ReactNode {
  let content: ReactNode = node.text ?? "";
  for (const mark of node.marks ?? []) {
    content = withMark(content, mark);
  }
  return content;
}

function withMark(content: ReactNode, mark: { type: string; attrs?: Record<string, unknown> }): ReactNode {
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
      return <ArticleLink href={String(mark.attrs?.href ?? "")}>{content}</ArticleLink>;
    default:
      return content;
  }
}

/** Opens in a new tab, so the customer keeps the page they are on. A link within the help centre's own page has nowhere to go here, so its text stays plain. */
function ArticleLink({ href, children }: { href: string; children: ReactNode }) {
  if (!isWebOrEmailLink(href)) {
    return <>{children}</>;
  }
  return (
    <a href={href} target="_blank" rel="noopener noreferrer">
      {children}
    </a>
  );
}

function ImageButton({ image, onOpen }: { image: ArticleImage; onOpen: OpenImage }) {
  const { t } = useTranslation("widget");
  const label = image.alt === "" ? t("article.openUntitledImage") : t("article.openImage", { alt: image.alt });
  return (
    <button type="button" aria-label={label} onClick={() => onOpen(image)} className="block max-w-full cursor-zoom-in">
      <img src={image.src} alt={image.alt} loading="lazy" />
    </button>
  );
}

/** The image over the whole page. A click anywhere or Escape closes it. */
function ImageViewer({ image, onClose }: { image: ArticleImage; onClose: () => void }) {
  const { t } = useTranslation("widget");
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    dialogRef.current?.showModal();
  }, []);

  return (
    <dialog
      ref={dialogRef}
      aria-label={image.alt}
      onClose={onClose}
      onClick={onClose}
      // Escape closes the image only, not the widget behind it.
      onKeyDown={(event) => event.stopPropagation()}
      className="fixed inset-0 m-0 flex h-dvh max-h-none w-screen max-w-none cursor-zoom-out items-center justify-center border-0 bg-black/80 p-6"
    >
      <img src={image.src} alt={image.alt} className="max-h-full max-w-full rounded-[10px] bg-white object-contain" />
      <button
        type="button"
        aria-label={t("close")}
        className="absolute top-4 right-4 flex size-10 items-center justify-center rounded-full bg-white text-widget-text"
      >
        <X className="size-5" aria-hidden="true" />
      </button>
    </dialog>
  );
}
