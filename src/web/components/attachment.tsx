import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Download, File, FileCode, FileImage, FileMusic, FileText, FileVideoCamera, RotateCcw, X, type LucideIcon } from "lucide-react";
import type { Attachment as AttachmentFile } from "../../shared/types";
import { attachmentUrl } from "../api";
import { previewKind, previewableAttachments, type PreviewKind } from "../lib/attachment-kind";
import { formatBytes } from "../lib/format";
import { MediaViewer, type ViewerItem } from "./media-viewer";
import { Button, DownloadLink, IconButton } from "./button";
import { cx } from "../lib/cx";

const ICON_BY_KIND: Record<PreviewKind, LucideIcon> = {
  image: FileImage,
  pdf: FileText,
  video: FileVideoCamera,
  audio: FileMusic,
  text: FileCode,
  none: File,
};

/** The icon beside a file's name, by how the file previews. */
export function FileTypeIcon({ kind }: { kind: PreviewKind }) {
  const Icon = ICON_BY_KIND[kind];
  return <Icon className="size-4 text-muted" aria-hidden="true" />;
}

interface AttachmentProps {
  attachment: AttachmentFile;
  /** Opens the viewer on this file. A file that only downloads never calls it. */
  onOpen: () => void;
}

/**
 * One attached file. An image shows as a thumbnail; a PDF, video, audio or
 * text file as a chip; both open the viewer. Anything else is a chip that
 * downloads the file.
 */
export function Attachment({ attachment, onOpen }: AttachmentProps) {
  const kind = previewKind(attachment);
  if (kind === "image") {
    return <AttachmentThumbnail attachment={attachment} onOpen={onOpen} />;
  }
  if (kind === "none") {
    return <AttachmentDownloadChip attachment={attachment} />;
  }
  return <AttachmentOpenChip attachment={attachment} kind={kind} onOpen={onOpen} />;
}

/** The file name, cut short when the chip runs out of room, and the size beside it. */
function NameAndSize({ attachment }: { attachment: Pick<AttachmentFile, "fileName" | "sizeBytes"> }) {
  return (
    <>
      <span className="min-w-0 truncate">{attachment.fileName}</span>
      <span className="shrink-0 text-xs text-muted">{formatBytes(attachment.sizeBytes)}</span>
    </>
  );
}

/** About 240px wide, never wider than the message. If the image fails to load, the chip takes its place. */
function AttachmentThumbnail({ attachment, onOpen }: AttachmentProps) {
  const { t } = useTranslation();
  const [failed, setFailed] = useState(false);
  if (failed) {
    return <AttachmentOpenChip attachment={attachment} kind="image" onOpen={onOpen} />;
  }
  const label = t("attachments.open", { name: attachment.fileName, size: formatBytes(attachment.sizeBytes) });
  return (
    <button type="button" onClick={onOpen} aria-label={label} className="group flex w-60 max-w-full flex-col gap-1.5 rounded-control text-left">
      <img
        src={attachmentUrl(attachment)}
        alt=""
        width={attachment.width ?? undefined}
        height={attachment.height ?? undefined}
        loading="lazy"
        onError={() => setFailed(true)}
        className="h-auto max-h-60 w-full rounded-control border border-line bg-sunken object-cover transition-colors group-hover:border-line-strong"
      />
      <span className="flex min-w-0 items-baseline gap-2 text-[13px] text-text">
        <NameAndSize attachment={attachment} />
      </span>
    </button>
  );
}

function AttachmentOpenChip({ attachment, kind, onOpen }: AttachmentProps & { kind: PreviewKind }) {
  const { t } = useTranslation();
  const label = t("attachments.open", { name: attachment.fileName, size: formatBytes(attachment.sizeBytes) });
  return (
    <Button size="small" icon={<FileTypeIcon kind={kind} />} onClick={onOpen} aria-label={label} className="max-w-full">
      <NameAndSize attachment={attachment} />
    </Button>
  );
}

function AttachmentDownloadChip({ attachment }: { attachment: AttachmentFile }) {
  const { t } = useTranslation();
  const label = t("attachments.download", { name: attachment.fileName, size: formatBytes(attachment.sizeBytes) });
  return (
    <DownloadLink
      size="small"
      href={attachmentUrl(attachment)}
      fileName={attachment.fileName}
      label={label}
      icon={<FileTypeIcon kind="none" />}
      className="max-w-full"
    >
      <NameAndSize attachment={attachment} />
      <Download className="size-3.5 shrink-0 text-muted" aria-hidden="true" />
    </DownloadLink>
  );
}

/** Images first, as thumbnails; then every other file, as chips. */
function splitImagesFromFiles(attachments: AttachmentFile[]): { images: AttachmentFile[]; files: AttachmentFile[] } {
  const images: AttachmentFile[] = [];
  const files: AttachmentFile[] = [];
  for (const attachment of attachments) {
    if (previewKind(attachment) === "image") {
      images.push(attachment);
    } else {
      files.push(attachment);
    }
  }
  return { images, files };
}

function viewerItems(attachments: AttachmentFile[]): ViewerItem[] {
  const items: ViewerItem[] = [];
  for (const attachment of attachments) {
    items.push({ kind: "attachment", attachment });
  }
  return items;
}

/**
 * A message's attachments: images side by side as thumbnails (wrapping when
 * the column is narrow), then the other files as chips. It owns the viewer,
 * which moves through the files that preview in the order they show here.
 */
export function AttachmentList({ attachments }: { attachments: AttachmentFile[] }) {
  const { t } = useTranslation();
  const [openIndex, setOpenIndex] = useState<number | null>(null);
  const { images, files } = splitImagesFromFiles(attachments);
  const previewable = previewableAttachments([...images, ...files]);

  function renderItem(attachment: AttachmentFile) {
    return (
      <li key={attachment.id} className="max-w-full min-w-0">
        <Attachment attachment={attachment} onOpen={() => setOpenIndex(previewable.indexOf(attachment))} />
      </li>
    );
  }

  return (
    <div role="group" aria-label={t("attachments.list")} className="flex flex-col gap-3">
      {images.length > 0 ? <ul className="flex flex-wrap gap-3">{images.map(renderItem)}</ul> : null}
      {files.length > 0 ? <ul className="flex flex-wrap gap-2">{files.map(renderItem)}</ul> : null}
      <MediaViewer items={viewerItems(previewable)} index={openIndex} onIndexChange={setOpenIndex} onClose={() => setOpenIndex(null)} />
    </div>
  );
}

// ---------- A file being attached ----------

/** Where a file being attached stands: going up, failed, or uploaded and ready to send. */
export type UploadStatus = "uploading" | "failed" | "ready";

interface AttachmentUploadProps {
  file: Pick<AttachmentFile, "fileName" | "sizeBytes" | "contentType">;
  status: UploadStatus;
  /** How much has gone up, 0 to 1, while uploading. */
  progress: number;
  onRemove: () => void;
  /** Uploads it again after it failed. */
  onRetry: () => void;
}

/**
 * A file attached to a message that hasn't been sent yet: its name and size,
 * a progress bar while it uploads, Try again when the upload failed, and ×
 * to take it off the message.
 */
export function AttachmentUpload({ file, status, progress, onRemove, onRetry }: AttachmentUploadProps) {
  const { t } = useTranslation();
  const failed = status === "failed";
  return (
    <div className={cx("flex w-64 max-w-full flex-col overflow-hidden rounded-control border bg-surface", failed ? "border-danger" : "border-line")}>
      <div className="flex h-control-sm min-w-0 items-center gap-1.5 pr-0.5 pl-2.5 text-[13px] text-text">
        <FileTypeIcon kind={previewKind(file)} />
        <NameAndSize attachment={file} />
        <span className="flex-1" />
        {failed ? (
          <IconButton size="small" label={t("attachments.retry", { name: file.fileName })} onClick={onRetry}>
            <RotateCcw className="size-3.5" aria-hidden="true" />
          </IconButton>
        ) : null}
        <IconButton size="small" label={t("attachments.remove", { name: file.fileName })} onClick={onRemove}>
          <X className="size-3.5" aria-hidden="true" />
        </IconButton>
      </div>
      {status === "uploading" ? <UploadProgress fileName={file.fileName} progress={progress} /> : null}
    </div>
  );
}

/** A thin bar along the chip's bottom edge. */
function UploadProgress({ fileName, progress }: { fileName: string; progress: number }) {
  const { t } = useTranslation();
  const percent = Math.round(progress * 100);
  return (
    <div
      role="progressbar"
      aria-label={t("attachments.uploading", { name: fileName })}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={percent}
      className="h-1 w-full bg-line"
    >
      <div className="h-full bg-brand-500 transition-[width] duration-200" style={{ width: `${percent}%` }} />
    </div>
  );
}
