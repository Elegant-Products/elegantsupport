import { useEffect, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { AlertTriangle, Download } from "lucide-react";
import type { Attachment as AttachmentFile } from "../../shared/types";
import { attachmentUrl } from "../api";
import { useAttachmentFile, useAttachmentText } from "../api/queries";
import { previewKind, type PreviewKind } from "../lib/attachment-kind";
import { DownloadLink } from "./button";
import { Spinner } from "./states";

/**
 * The file itself inside the viewer, centred and fitted to the room it has,
 * with its own loading and error states. Text is fetched and shown as plain
 * text, never as HTML.
 */
export function AttachmentPreview({ attachment }: { attachment: AttachmentFile }) {
  const kind = previewKind(attachment);
  if (kind === "text") {
    return <TextPreview attachment={attachment} />;
  }
  if (kind === "pdf") {
    return <PdfPreview attachment={attachment} />;
  }
  return <MediaPreview kind={kind} url={attachmentUrl(attachment)} label={attachment.fileName} failure={<AttachmentError attachment={attachment} />} />;
}

/** An image from page content, such as a help-centre article, inside the viewer. */
export function ImagePreview({ src, alt }: { src: string; alt: string }) {
  const { t } = useTranslation();
  const failure = <PreviewError title={t("viewer.imageFailed")} hint={t("viewer.imageFailedHint")} />;
  return <MediaPreview kind="image" url={src} label={alt} failure={failure} />;
}

type LoadStatus = "loading" | "ready" | "failed";

interface MediaPreviewProps {
  kind: PreviewKind;
  url: string;
  /** What the image is, for screen readers. */
  label: string;
  /** Shown in its place when the browser can't load it. */
  failure: ReactNode;
}

/** An image, video or audio file: the browser loads it, and tells us when it has or when it can't. */
function MediaPreview({ kind, url, label, failure }: MediaPreviewProps) {
  const [status, setStatus] = useState<LoadStatus>("loading");
  if (status === "failed") {
    return failure;
  }
  return (
    <div className="relative flex size-full items-center justify-center">
      {status === "loading" ? <PreviewLoading /> : null}
      <MediaElement kind={kind} url={url} label={label} onReady={() => setStatus("ready")} onFailed={() => setStatus("failed")} />
    </div>
  );
}

interface MediaElementProps {
  kind: PreviewKind;
  url: string;
  label: string;
  onReady: () => void;
  onFailed: () => void;
}

/** The element that shows the file. An image is never enlarged past its own size. */
function MediaElement({ kind, url, label, onReady, onFailed }: MediaElementProps) {
  if (kind === "image") {
    return <img src={url} alt={label} onLoad={onReady} onError={onFailed} className="max-h-full max-w-full rounded-control object-contain" />;
  }
  if (kind === "video") {
    return <video src={url} controls preload="metadata" onLoadedMetadata={onReady} onError={onFailed} className="max-h-full max-w-full rounded-control" />;
  }
  return <audio src={url} controls preload="metadata" onLoadedMetadata={onReady} onError={onFailed} className="w-full max-w-md" />;
}

/**
 * The PDF is fetched first, so it has a loading and an error state, then
 * shown from memory in the browser's own PDF viewer. It is always labelled a
 * PDF, whatever type the server sent, so the frame never renders it as a page.
 */
function PdfPreview({ attachment }: { attachment: AttachmentFile }) {
  const file = useAttachmentFile(attachment);
  const [address, setAddress] = useState<string | null>(null);

  useEffect(() => {
    if (!file.data) {
      return;
    }
    const pdf = new Blob([file.data], { type: "application/pdf" });
    const objectUrl = URL.createObjectURL(pdf);
    setAddress(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [file.data]);

  if (file.isError) {
    return <AttachmentError attachment={attachment} />;
  }
  if (address === null) {
    return (
      <div className="relative flex size-full items-center justify-center">
        <PreviewLoading />
      </div>
    );
  }
  return <iframe src={address} title={attachment.fileName} className="size-full max-w-5xl rounded-control border-0 bg-surface" />;
}

function TextPreview({ attachment }: { attachment: AttachmentFile }) {
  const text = useAttachmentText(attachment);
  if (text.isPending) {
    return (
      <div className="relative flex size-full items-center justify-center">
        <PreviewLoading />
      </div>
    );
  }
  if (text.isError) {
    return <AttachmentError attachment={attachment} />;
  }
  // Focusable, so the box scrolls with the keyboard too.
  return (
    <pre
      tabIndex={0}
      aria-label={attachment.fileName}
      className="size-full max-w-5xl overflow-auto rounded-control border border-line bg-surface p-4 font-mono text-[13px] leading-relaxed whitespace-pre text-text"
    >
      {text.data}
    </pre>
  );
}

/** A spinner on a small card, so it shows on the dark backdrop in light and dark mode. */
function PreviewLoading() {
  return (
    <div className="absolute inset-0 flex items-center justify-center">
      <div className="rounded-full bg-surface p-3 text-muted shadow-modal">
        <Spinner size={24} />
      </div>
    </div>
  );
}

interface PreviewErrorProps {
  title: string;
  hint: string;
  /** A way forward, such as Download. */
  children?: ReactNode;
}

function PreviewError({ title, hint, children }: PreviewErrorProps) {
  return (
    <div role="alert" className="flex max-w-sm flex-col items-center gap-3 rounded-panel border border-line bg-surface p-6 text-center">
      <AlertTriangle className="size-5 text-danger" aria-hidden="true" />
      <div className="flex flex-col gap-1">
        <p className="font-medium text-ink">{title}</p>
        <p className="text-muted">{hint}</p>
      </div>
      {children}
    </div>
  );
}

/** A file that couldn't be shown can still be downloaded and opened on the device. */
function AttachmentError({ attachment }: { attachment: AttachmentFile }) {
  const { t } = useTranslation();
  return (
    <PreviewError title={t("attachments.loadFailed")} hint={t("attachments.loadFailedHint")}>
      <DownloadLink
        variant="primary"
        size="small"
        href={attachmentUrl(attachment)}
        fileName={attachment.fileName}
        icon={<Download className="size-4" aria-hidden="true" />}
      >
        {t("attachments.downloadButton")}
      </DownloadLink>
    </PreviewError>
  );
}
