import { useState } from "react";
import { useTranslation } from "react-i18next";
import { attachmentProblem, MAX_ATTACHMENT_BYTES } from "../../shared/attachments";
import type { WidgetAttachment } from "../../shared/types";
import { formatBytes } from "../lib/format";
import type { UploadFile } from "./chat-conversation";
import { failureText } from "./widget-api";

/**
 * The files on the message a customer is writing in the widget. Each file is checked
 * against the same size limit and blocked types as an agent's (shared/attachments.ts),
 * then uploads on its own; a failed one can be removed. `ready` is what the message sends.
 */

export interface PickedFile {
  key: string;
  fileName: string;
  sizeBytes: number;
  status: "uploading" | "ready" | "failed";
  /** Set once the upload finished. */
  attachment: WidgetAttachment | null;
  /** Why the upload failed. */
  error: string | null;
}

let nextKey = 0;

function newKey(): string {
  nextKey += 1;
  return `file-${nextKey}`;
}

export function useWidgetUploads(uploadFile: UploadFile | null) {
  const { t } = useTranslation("widget");
  const [files, setFiles] = useState<PickedFile[]>([]);
  // Files refused before uploading, one line each.
  const [refusals, setRefusals] = useState<string[]>([]);

  function change(key: string, patch: Partial<PickedFile>) {
    setFiles((current) => current.map((picked) => (picked.key === key ? { ...picked, ...patch } : picked)));
  }

  async function upload(key: string, file: File, upload: UploadFile) {
    try {
      const attachment = await upload(file);
      change(key, { status: "ready", attachment });
    } catch (failure) {
      change(key, { status: "failed", error: failureText(failure, t("files.uploadFailed", { name: file.name })) });
    }
  }

  function refusalFor(file: File): string | null {
    const problem = attachmentProblem(file);
    if (problem === "blocked") {
      return t("files.blocked", { name: file.name });
    }
    if (problem === "tooLarge") {
      return t("files.tooLarge", { name: file.name, limit: formatBytes(MAX_ATTACHMENT_BYTES) });
    }
    return null;
  }

  /** Starts uploading the files that are allowed, and says which ones weren't. */
  function add(picked: File[]) {
    if (uploadFile === null) {
      return;
    }
    const refused: string[] = [];
    for (const file of picked) {
      const refusal = refusalFor(file);
      if (refusal) {
        refused.push(refusal);
        continue;
      }
      const key = newKey();
      setFiles((current) => [...current, { key, fileName: file.name, sizeBytes: file.size, status: "uploading", attachment: null, error: null }]);
      void upload(key, file, uploadFile);
    }
    setRefusals(refused);
  }

  function remove(key: string) {
    setFiles((current) => current.filter((picked) => picked.key !== key));
  }

  /** After sending: the message took the files. */
  function clear() {
    setFiles([]);
    setRefusals([]);
  }

  /** Puts the files back after a send failed. */
  function restore(attachments: WidgetAttachment[]) {
    const restored: PickedFile[] = [];
    for (const attachment of attachments) {
      restored.push({ key: newKey(), fileName: attachment.fileName, sizeBytes: attachment.sizeBytes, status: "ready", attachment, error: null });
    }
    setFiles((current) => [...restored, ...current]);
  }

  const ready: WidgetAttachment[] = [];
  let uploading = false;
  for (const picked of files) {
    if (picked.attachment) {
      ready.push(picked.attachment);
    }
    if (picked.status === "uploading") {
      uploading = true;
    }
  }

  return { files, refusals, ready, uploading, add, remove, clear, restore };
}
