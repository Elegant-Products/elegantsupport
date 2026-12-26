import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { X } from "lucide-react";
import { isWebOrEmailLink } from "../../shared/links";
import type { ArticleNode } from "../../shared/types";
import { youtubeIdOf, youtubePlayerUrl, youtubePosterUrl } from "../../shared/videos";

/**
 * An article's text in the widget, in the help centre's formatted-text style. The server
 * has parsed the Markdown; this builds elements from it, never HTML, so nothing in an
 * article can inject markup. A click on an image shows it in full, and one on a video plays it.
 */

interface ArticleImage {
  src: string;
  alt: string;
}

interface ArticleVideo {
  youtubeId: string;
  title: string;
}

/** What a click in the article opens over the page. */
type OpenedMedia = { kind: "image"; image: ArticleImage } | { kind: "video"; video: ArticleVideo };

type OpenMedia = (media: OpenedMedia) => void;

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
  const [opened, setOpened] = useState<OpenedMedia | null>(null);
  const close = () => setOpened(null);
  return (
    <>
      <div className="es-prose" style={proseColours(brandColor)}>
        {renderChildren(body, setOpened)}
      </div>
      {opened?.kind === "image" ? <ImageViewer image={opened.image} onClose={close} /> : null}
      {opened?.kind === "video" ? <VideoViewer video={opened.video} onClose={close} /> : null}
    </>
  );
}

function renderChildren(node: ArticleNode, onOpen: OpenMedia): ReactNode[] {
  const children: ReactNode[] = [];
  for (const [index, child] of (node.content ?? []).entries()) {
    children.push(<ArticlePart key={index} node={child} onOpen={onOpen} />);
  }
  return children;
}

function ArticlePart({ node, onOpen }: { node: ArticleNode; onOpen: OpenMedia }) {
  const children = renderChildren(node, onOpen);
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
    case "table":
      // A wide table scrolls sideways on its own, not the widget.
      return (
        <div className="es-table" tabIndex={0}>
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
    case "image":
      return renderImage(node, onOpen);
    default:
      return <>{children}</>;
  }
}

/** An image, or a video when its address is one. */
function renderImage(node: ArticleNode, onOpen: OpenMedia): ReactNode {
  const src = String(node.attrs?.src ?? "");
  const alt = String(node.attrs?.alt ?? "");
  const youtubeId = youtubeIdOf(src);
  if (youtubeId === null) {
    return <ImageButton image={{ src, alt }} onOpen={onOpen} />;
  }
  return <VideoButton video={{ youtubeId, title: alt }} onOpen={onOpen} />;
}

/** A column's alignment, from Markdown's |:---:| row. */
function cellAlignment(node: ArticleNode): CSSProperties | undefined {
  const align = node.attrs?.align;
  if (align === "center" || align === "right") {
    return { textAlign: align };
  }
  return undefined;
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

function ImageButton({ image, onOpen }: { image: ArticleImage; onOpen: OpenMedia }) {
  const { t } = useTranslation("widget");
  const label = image.alt === "" ? t("article.openUntitledImage") : t("article.openImage", { alt: image.alt });
  return (
    <button type="button" aria-label={label} onClick={() => onOpen({ kind: "image", image })} className="block max-w-full cursor-zoom-in">
      <img src={image.src} alt={image.alt} loading="lazy" />
    </button>
  );
}

/** The video's picture with a play button. */
function VideoButton({ video, onOpen }: { video: ArticleVideo; onOpen: OpenMedia }) {
  const { t } = useTranslation("widget");
  const label = video.title === "" ? t("article.playUntitledVideo") : t("article.playVideo", { title: video.title });
  return (
    <button type="button" aria-label={label} onClick={() => onOpen({ kind: "video", video })} className="es-video">
      <img src={youtubePosterUrl(video.youtubeId)} alt="" loading="lazy" />
    </button>
  );
}

function ImageViewer({ image, onClose }: { image: ArticleImage; onClose: () => void }) {
  return (
    <MediaDialog label={image.alt} onClose={onClose}>
      <img src={image.src} alt={image.alt} className="max-h-full max-w-full rounded-[10px] bg-white object-contain" />
    </MediaDialog>
  );
}

/** The player only exists while this is open, so closing it stops the video. */
function VideoViewer({ video, onClose }: { video: ArticleVideo; onClose: () => void }) {
  return (
    <MediaDialog label={video.title} onClose={onClose}>
      <iframe
        src={youtubePlayerUrl(video.youtubeId)}
        title={video.title}
        allow="autoplay; encrypted-media; picture-in-picture"
        referrerPolicy="strict-origin-when-cross-origin"
        allowFullScreen
        className="aspect-video max-h-full w-full max-w-4xl rounded-[10px] border-0 bg-black"
      />
    </MediaDialog>
  );
}

/** An image or a video over the whole page. A click anywhere or Escape closes it. */
function MediaDialog({ label, onClose, children }: { label: string; onClose: () => void; children: ReactNode }) {
  const { t } = useTranslation("widget");
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    dialogRef.current?.showModal();
  }, []);

  return (
    <dialog
      ref={dialogRef}
      aria-label={label}
      onClose={onClose}
      onClick={onClose}
      // Escape closes this only, not the widget behind it.
      onKeyDown={(event) => event.stopPropagation()}
      className="fixed inset-0 m-0 flex h-dvh max-h-none w-screen max-w-none cursor-zoom-out items-center justify-center border-0 bg-black/80 p-6"
    >
      {children}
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
