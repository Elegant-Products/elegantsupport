import { attachmentProblem, MAX_ATTACHMENT_BYTES } from "../../../shared/attachments";
import type { Attachment, Id } from "../../../shared/types";
import { formatBytes } from "../../lib/format";
import { ApiError } from "../client";
import { isFailing, respond } from "./simulate";
import { newId } from "./store";

/**
 * The mock's attachment files. The seeded ones are small demo files bundled
 * in public/demo-files, one per file name in the fixtures. Files an agent
 * uploads stay in the page as blob addresses until it reloads.
 * ?fail=attachmentUrl points every attachment at a blob address that doesn't
 * exist, to see the thumbnails' and the viewer's error states. (A missing
 * path under the dev server would come back as the app's own page, not as an
 * error.) ?fail=uploadAttachment stops every upload halfway.
 */

/** Files uploaded since the page loaded, by attachment id, with the blob address each one loads from. */
const uploads = new Map<Id, { attachment: Attachment; url: string }>();

export function attachmentUrl(attachment: Attachment): string {
  if (isFailing("attachmentUrl")) {
    return `blob:${window.location.origin}/00000000-0000-4000-8000-000000000000`;
  }
  const upload = uploads.get(attachment.id);
  if (upload) {
    return upload.url;
  }
  return `/demo-files/${encodeURIComponent(attachment.fileName)}`;
}

/** The file's contents, for a preview that needs them in hand (text and PDF). */
export async function readAttachment(attachment: Attachment): Promise<Blob> {
  const response = await fetch(attachmentUrl(attachment));
  if (!response.ok) {
    throw new ApiError("We couldn't load that file. Download it instead.", response.status);
  }
  const file = await response.blob();
  return respond("readAttachment", () => file);
}

// ---------- Uploads ----------

const PROGRESS_STEPS = 10;
/** A small file takes about a second to "upload"; a big one up to three. */
const SHORTEST_UPLOAD_MS = 900;
const LONGEST_UPLOAD_MS = 3000;

function uploadDuration(sizeBytes: number): number {
  const share = sizeBytes / MAX_ATTACHMENT_BYTES;
  return SHORTEST_UPLOAD_MS + share * (LONGEST_UPLOAD_MS - SHORTEST_UPLOAD_MS);
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** The server refuses what the composer refuses, in case a file gets past it. */
function checkAllowed(file: File): void {
  const problem = attachmentProblem(file);
  if (problem === "blocked") {
    throw new ApiError(`${file.name} is a program, and programs can't be attached.`, 415);
  }
  if (problem === "tooLarge") {
    throw new ApiError(`${file.name} is over the ${formatBytes(MAX_ATTACHMENT_BYTES)} limit.`, 413);
  }
}

/** An image's width and height, so its thumbnail holds its space. Null for other files, or an image the browser can't read. */
async function imageSize(file: File): Promise<{ width: number | null; height: number | null }> {
  if (!file.type.startsWith("image/")) {
    return { width: null, height: null };
  }
  try {
    const bitmap = await createImageBitmap(file);
    const size = { width: bitmap.width, height: bitmap.height };
    bitmap.close();
    return size;
  } catch {
    return { width: null, height: null };
  }
}

/** "Uploads" the file in ten steps, reporting progress after each, then keeps it in the page. */
export async function uploadAttachment(file: File, onProgress: (fraction: number) => void): Promise<Attachment> {
  checkAllowed(file);
  const stepMs = uploadDuration(file.size) / PROGRESS_STEPS;
  const failHalfway = isFailing("uploadAttachment");
  for (let step = 1; step <= PROGRESS_STEPS; step += 1) {
    await wait(stepMs);
    if (failHalfway && step === PROGRESS_STEPS / 2) {
      throw new ApiError(`${file.name} stopped uploading halfway. Check your connection and try again.`, 503);
    }
    onProgress(step / PROGRESS_STEPS);
  }
  const { width, height } = await imageSize(file);
  const attachment: Attachment = {
    id: newId("att"),
    fileName: file.name,
    sizeBytes: file.size,
    contentType: file.type || "application/octet-stream",
    width,
    height,
  };
  uploads.set(attachment.id, { attachment, url: URL.createObjectURL(file) });
  return structuredClone(attachment);
}

/** The uploaded files a new message carries, by the ids the composer sent. */
export function uploadedAttachments(attachmentIds: Id[]): Attachment[] {
  const attachments: Attachment[] = [];
  for (const attachmentId of attachmentIds) {
    const upload = uploads.get(attachmentId);
    if (!upload) {
      throw new ApiError("One of the files didn't finish uploading. Remove it and attach it again.", 400);
    }
    attachments.push(structuredClone(upload.attachment));
  }
  return attachments;
}
