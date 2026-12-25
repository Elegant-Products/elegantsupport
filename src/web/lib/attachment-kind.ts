import { extensionOf } from "../../shared/attachments";
import type { Attachment } from "../../shared/types";
import { mobileApp } from "./native-app";

/** How an attachment is shown: in the viewer as one of these, or "none" for a file that only downloads. */
export type PreviewKind = "image" | "pdf" | "video" | "audio" | "text" | "none";

const IMAGE_TYPES = new Set(["image/png", "image/jpeg", "image/gif", "image/webp"]);
const TEXT_TYPES = new Set(["text/plain", "text/csv", "application/json"]);

const KIND_BY_EXTENSION: Record<string, PreviewKind> = {
  png: "image",
  jpg: "image",
  jpeg: "image",
  gif: "image",
  webp: "image",
  pdf: "pdf",
  mp4: "video",
  webm: "video",
  mov: "video",
  mp3: "audio",
  wav: "audio",
  ogg: "audio",
  m4a: "audio",
  txt: "text",
  log: "text",
  csv: "text",
  json: "text",
};

/*
 * SVG and HTML never preview, not even as an image. A customer can hide a
 * script inside either one, and showing the file in the dashboard would run
 * it with the agent's session. They only download.
 */
const NEVER_PREVIEW_TYPES = new Set(["image/svg+xml", "text/html", "application/xhtml+xml"]);
const NEVER_PREVIEW_EXTENSIONS = new Set(["svg", "svgz", "html", "htm", "xhtml"]);

function kindFromContentType(contentType: string): PreviewKind | null {
  if (IMAGE_TYPES.has(contentType)) {
    return "image";
  }
  if (contentType === "application/pdf") {
    return "pdf";
  }
  if (contentType.startsWith("video/")) {
    return "video";
  }
  if (contentType.startsWith("audio/")) {
    return "audio";
  }
  if (TEXT_TYPES.has(contentType)) {
    return "text";
  }
  return null;
}

/** Android's web view shows a PDF as a blank page, so in the app there a PDF opens through the share sheet instead. */
const canPreviewPdf = mobileApp === null || navigator.pdfViewerEnabled;

/** Picks the preview from the content type, and from the file extension when the type says nothing useful. */
export function previewKind(attachment: Pick<Attachment, "fileName" | "contentType">): PreviewKind {
  const contentType = attachment.contentType.toLowerCase();
  const extension = extensionOf(attachment.fileName);
  if (NEVER_PREVIEW_TYPES.has(contentType) || NEVER_PREVIEW_EXTENSIONS.has(extension)) {
    return "none";
  }
  const kind = kindFromContentType(contentType) ?? KIND_BY_EXTENSION[extension] ?? "none";
  if (kind === "pdf" && !canPreviewPdf) {
    return "none";
  }
  return kind;
}

/** The attachments that open in the viewer, in their order in the message. */
export function previewableAttachments(attachments: Attachment[]): Attachment[] {
  const previewable: Attachment[] = [];
  for (const attachment of attachments) {
    if (previewKind(attachment) !== "none") {
      previewable.push(attachment);
    }
  }
  return previewable;
}
