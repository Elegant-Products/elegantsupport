import type { Attachment } from "../../../shared/types";
import { ApiError, type ApiClient } from "../client";
import { errorFrom, requestJson } from "./request";

/** Uploads and attachments, stored in R2 by the Worker. */

/** Where the browser loads an attachment from: the Worker, after it checks the session. */
export function attachmentUrl(attachment: Attachment): string {
  return `/api/attachments/${encodeURIComponent(attachment.id)}`;
}

function uploadForm(file: File): FormData {
  const form = new FormData();
  form.append("file", file);
  return form;
}

/** fetch can't report upload progress, so attachments go up with XMLHttpRequest. */
function uploadWithProgress(file: File, onProgress: (fraction: number) => void): Promise<Attachment> {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open("POST", "/api/attachments");
    request.responseType = "json";
    request.upload.onprogress = (event) => {
      if (event.lengthComputable) {
        onProgress(event.loaded / event.total);
      }
    };
    request.onload = () => {
      if (request.status >= 200 && request.status < 300) {
        resolve(request.response as Attachment);
        return;
      }
      const message = (request.response as { message?: string } | null)?.message ?? "Something went wrong on our side. Try again in a moment.";
      reject(new ApiError(message, request.status));
    };
    request.onerror = () => reject(new ApiError(`${file.name} stopped uploading. Check your connection and try again.`, 503));
    request.send(uploadForm(file));
  });
}

async function readAttachment(attachment: Attachment): Promise<Blob> {
  let response: Response;
  try {
    response = await fetch(attachmentUrl(attachment), { credentials: "same-origin" });
  } catch {
    throw new ApiError("We couldn't load that file. Download it instead.", 503);
  }
  if (!response.ok) {
    throw await errorFrom(response);
  }
  return response.blob();
}

export const filesApi: Pick<ApiClient, "uploadImage" | "uploadAttachment" | "readAttachment"> = {
  uploadImage: (file) => requestJson<{ url: string }>("POST", "/images", uploadForm(file)),
  uploadAttachment: uploadWithProgress,
  readAttachment,
};
