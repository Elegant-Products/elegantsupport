import type { Attachment } from "../../../shared/types";
import { ApiError } from "../client";
import { isFailing, respond } from "./simulate";

/**
 * The mock's attachment files are small demo files bundled in
 * public/demo-files, one per file name in the fixtures. ?fail=attachmentUrl
 * points every attachment at a blob address that doesn't exist, to see the
 * thumbnails' and the viewer's error states. (A missing path under the dev
 * server would come back as the app's own page, not as an error.)
 */
export function attachmentUrl(attachment: Attachment): string {
  if (isFailing("attachmentUrl")) {
    return `blob:${window.location.origin}/00000000-0000-4000-8000-000000000000`;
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
