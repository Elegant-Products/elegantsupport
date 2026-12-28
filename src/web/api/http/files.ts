import type { Attachment, OriginalEmail } from "../../../shared/types";
import type { ApiClient } from "../client";
import i18n from "../../i18n";
import { apiErrorFor, errorFrom, networkError, requestJson } from "./request";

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
      reject(apiErrorFor(request.status, request.response as { message?: string } | null));
    };
    request.onerror = () => reject(networkError(i18n.t("errors.uploadStopped", { name: file.name })));
    request.send(uploadForm(file));
  });
}

async function readAttachment(attachment: Attachment): Promise<Blob> {
  let response: Response;
  try {
    response = await fetch(attachmentUrl(attachment), { credentials: "same-origin" });
  } catch {
    throw networkError(i18n.t("errors.fileNotLoaded"));
  }
  if (!response.ok) {
    throw await errorFrom(response);
  }
  return response.blob();
}

export const filesApi: Pick<ApiClient, "uploadImage" | "uploadAttachment" | "readAttachment" | "readOriginalEmail"> = {
  uploadImage: (file) => requestJson<{ url: string }>("POST", "/images", uploadForm(file)),
  uploadAttachment: uploadWithProgress,
  readAttachment,
  readOriginalEmail: (messageId) => requestJson<OriginalEmail>("GET", `/messages/${encodeURIComponent(messageId)}/original-email`),
};
