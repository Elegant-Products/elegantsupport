import { useRef, type KeyboardEvent, type MouseEvent, type RefObject, type TouchEvent } from "react";
import { useTranslation } from "react-i18next";
import { ChevronLeft, ChevronRight, Download, X } from "lucide-react";
import type { Attachment as AttachmentFile } from "../../shared/types";
import { attachmentUrl } from "../api";
import { formatBytes } from "../lib/format";
import { AttachmentPreview, ImagePreview } from "./attachment-preview";
import { Button, DownloadLink, IconButton } from "./button";
import { useModalDialog } from "./modal";

/** How far a finger must travel sideways before a swipe moves to the next file. */
const SWIPE_DISTANCE_PX = 50;

/** Something the viewer shows: a message's attached file, or an image from page content such as a help-centre article. */
export type ViewerItem = { kind: "attachment"; attachment: AttachmentFile } | { kind: "image"; src: string; alt: string };

interface MediaViewerProps {
  /** What the viewer moves through, in order. */
  items: ViewerItem[];
  /** The file showing, or null while the viewer is closed. */
  index: number | null;
  onIndexChange: (index: number) => void;
  onClose: () => void;
}

/** The previous or next position, going round from the last file to the first and back. */
function wrapIndex(index: number, count: number): number {
  return (index + count) % count;
}

/** Arrow keys inside a playing video or audio file seek it; they don't change the file. */
function belongsToMedia(target: EventTarget): boolean {
  return target instanceof HTMLMediaElement;
}

/** A finger sliding sideways over a text file scrolls its long lines; it doesn't change the file. */
function startsInText(target: EventTarget): boolean {
  return target instanceof Element && target.closest("pre") !== null;
}

/**
 * A file or image opened full screen over a dark backdrop: a file's name,
 * size and Download, or an image's caption, with Close on top, and the file
 * or image centred below. Escape closes; ← and →, the arrow buttons or a
 * swipe move between the items. Built on the shared modal dialog, so focus
 * stays inside, the page behind is inert (its keyboard shortcuts stay quiet)
 * and focus returns to the thumbnail, chip or image that opened it. One
 * viewer for attachments and content images alike.
 */
export function MediaViewer({ items, index, onIndexChange, onClose }: MediaViewerProps) {
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const swipeStartX = useRef<number | null>(null);
  const dialogProps = useModalDialog(index !== null, onClose, () => closeButtonRef.current?.focus());
  const { t } = useTranslation();
  const current = index === null ? null : items[index];
  const hasSeveral = items.length > 1;

  function move(step: number) {
    if (index === null || !hasSeveral) {
      return;
    }
    onIndexChange(wrapIndex(index + step, items.length));
  }

  function onKeyDown(event: KeyboardEvent<HTMLDialogElement>) {
    if (belongsToMedia(event.target)) {
      return;
    }
    if (event.key === "ArrowLeft") {
      event.preventDefault();
      move(-1);
    }
    if (event.key === "ArrowRight") {
      event.preventDefault();
      move(1);
    }
  }

  function onTouchStart(event: TouchEvent<HTMLDivElement>) {
    if (startsInText(event.target)) {
      return;
    }
    swipeStartX.current = event.touches[0].clientX;
  }

  function onTouchEnd(event: TouchEvent<HTMLDivElement>) {
    const startX = swipeStartX.current;
    swipeStartX.current = null;
    if (startX === null) {
      return;
    }
    const distance = event.changedTouches[0].clientX - startX;
    if (distance > SWIPE_DISTANCE_PX) {
      move(-1);
    }
    if (distance < -SWIPE_DISTANCE_PX) {
      move(1);
    }
  }

  /** A click on the dark space around the file closes the viewer, like a modal's backdrop. */
  function onStageClick(event: MouseEvent<HTMLDivElement>) {
    if (event.target === event.currentTarget) {
      onClose();
    }
  }

  return (
    <dialog
      {...dialogProps}
      onKeyDown={onKeyDown}
      aria-label={current ? itemTitle(current, t("viewer.image")) : undefined}
      className="m-0 size-full max-h-none max-w-none border-0 bg-viewer-backdrop p-0 text-text backdrop:bg-transparent"
    >
      {current !== null && index !== null ? (
        <div className="@container flex size-full flex-col">
          <ViewerTopBar item={current} position={index + 1} total={items.length} closeButtonRef={closeButtonRef} onClose={onClose} />
          <div
            onClick={onStageClick}
            onTouchStart={onTouchStart}
            onTouchEnd={onTouchEnd}
            className="relative flex min-h-0 flex-1 items-center justify-center p-8 @max-lg:p-4"
          >
            <ItemPreview key={index} item={current} />
            {hasSeveral ? <ViewerArrows onPrevious={() => move(-1)} onNext={() => move(1)} /> : null}
          </div>
        </div>
      ) : null}
    </dialog>
  );
}

/** A file's name, or an image's alt text; an image without alt text is just "Image". */
function itemTitle(item: ViewerItem, untitledImage: string): string {
  if (item.kind === "attachment") {
    return item.attachment.fileName;
  }
  if (item.alt.trim() === "") {
    return untitledImage;
  }
  return item.alt;
}

function ItemPreview({ item }: { item: ViewerItem }) {
  if (item.kind === "attachment") {
    return <AttachmentPreview attachment={item.attachment} />;
  }
  return <ImagePreview src={item.src} alt={item.alt} />;
}

interface ViewerTopBarProps {
  item: ViewerItem;
  /** 1-based, for "2 of 3". */
  position: number;
  total: number;
  closeButtonRef: RefObject<HTMLButtonElement | null>;
  onClose: () => void;
}

function ViewerTopBar({ item, position, total, closeButtonRef, onClose }: ViewerTopBarProps) {
  const { t } = useTranslation();
  let counter: string | null = null;
  if (total > 1) {
    counter = t("attachments.counter", { current: position, total });
  }
  return (
    <div className="flex shrink-0 items-center gap-3 border-b border-line bg-surface px-4 py-2.5">
      {item.kind === "attachment" ? (
        <AttachmentHeading attachment={item.attachment} counter={counter} />
      ) : (
        <ImageHeading caption={itemTitle(item, t("viewer.image"))} counter={counter} />
      )}
      {item.kind === "attachment" ? <AttachmentDownload attachment={item.attachment} /> : null}
      <IconButton ref={closeButtonRef} label={t("actions.close")} onClick={onClose}>
        <X className="size-4" aria-hidden="true" />
      </IconButton>
    </div>
  );
}

/** The file's name, then its size and "2 of 3". */
function AttachmentHeading({ attachment, counter }: { attachment: AttachmentFile; counter: string | null }) {
  return (
    <div className="flex min-w-0 flex-1 flex-col">
      <p className="truncate font-medium text-ink">{attachment.fileName}</p>
      <p className="text-xs text-muted">
        {formatBytes(attachment.sizeBytes)}
        {counter !== null ? <span aria-live="polite">{` · ${counter}`}</span> : null}
      </p>
    </div>
  );
}

/** The image's alt text as its caption, up to two lines, then "2 of 3". */
function ImageHeading({ caption, counter }: { caption: string; counter: string | null }) {
  return (
    <div className="flex min-w-0 flex-1 flex-col">
      <p className="line-clamp-2 font-medium break-words text-ink">{caption}</p>
      {counter !== null ? (
        <p aria-live="polite" className="text-xs text-muted">
          {counter}
        </p>
      ) : null}
    </div>
  );
}

function AttachmentDownload({ attachment }: { attachment: AttachmentFile }) {
  const { t } = useTranslation();
  return (
    <DownloadLink
      size="small"
      href={attachmentUrl(attachment)}
      fileName={attachment.fileName}
      label={t("attachments.download", { name: attachment.fileName, size: formatBytes(attachment.sizeBytes) })}
      icon={<Download className="size-4" aria-hidden="true" />}
    >
      <span className="@max-sm:sr-only">{t("attachments.downloadButton")}</span>
    </DownloadLink>
  );
}

/** Previous and next, on the left and right edges of the file. */
function ViewerArrows({ onPrevious, onNext }: { onPrevious: () => void; onNext: () => void }) {
  const { t } = useTranslation();
  return (
    <>
      <div className="absolute top-1/2 left-3 -translate-y-1/2">
        <Button aria-label={t("attachments.previous")} title={t("attachments.previous")} onClick={onPrevious}>
          <ChevronLeft className="size-4" aria-hidden="true" />
        </Button>
      </div>
      <div className="absolute top-1/2 right-3 -translate-y-1/2">
        <Button aria-label={t("attachments.next")} title={t("attachments.next")} onClick={onNext}>
          <ChevronRight className="size-4" aria-hidden="true" />
        </Button>
      </div>
    </>
  );
}
