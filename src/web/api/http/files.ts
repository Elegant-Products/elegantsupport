import type { ApiClient } from "../client";
import { notBuilt } from "./not-built";

/** Uploads and attachments (R2). */
export const filesApi: Pick<ApiClient, "uploadImage" | "uploadAttachment" | "readAttachment"> = {
  uploadImage: () => notBuilt("uploadImage"),
  uploadAttachment: () => notBuilt("uploadAttachment"),
  readAttachment: () => notBuilt("readAttachment"),
};
