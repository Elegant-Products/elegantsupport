import { useState } from "react";
import { useTranslation } from "react-i18next";
import { attachmentProblem, MAX_ATTACHMENT_BYTES } from "../../../shared/attachments";
import type { Attachment } from "../../../shared/types";
import { useUploadAttachment } from "../../api/queries";
import type { UploadStatus } from "../../components/attachment";
import { formatBytes } from "../../lib/format";
import { errorMessage } from "../../lib/validation";

/** One file on a message being written. */
export interface PickedFile {
  key: string;
  fileName: string;
  sizeBytes: number;
  contentType: string;
  status: UploadStatus;
  /** 0 to 1 while uploading. */
  progress: number;
  /** The file itself, to upload again after a failure. Null for a file brought back from a draft, which is already uploaded. */
  file: File | null;
  /** Set once the upload finishes. */
  attachment: Attachment | null;
  /** Why the upload failed. */
  error: string | null;
}

let nextKey = 0;

function newKey(): string {
  nextKey += 1;
  return `picked-${nextKey}`;
}

/** A file from a saved draft: already uploaded. */
function fromAttachment(attachment: Attachment): PickedFile {
  return {
    key: newKey(),
    fileName: attachment.fileName,
    sizeBytes: attachment.sizeBytes,
    contentType: attachment.contentType,
    status: "ready",
    progress: 1,
    file: null,
    attachment,
    error: null,
  };
}

function fromFile(file: File): PickedFile {
  return {
    key: newKey(),
    fileName: file.name,
    sizeBytes: file.size,
    contentType: file.type,
    status: "uploading",
    progress: 0,
    file,
    attachment: null,
    error: null,
  };
}

function uploadedAttachments(files: PickedFile[]): Attachment[] {
  const attachments: Attachment[] = [];
  for (const picked of files) {
    if (picked.attachment) {
      attachments.push(picked.attachment);
    }
  }
  return attachments;
}

/**
 * The files on a reply, note or new conversation. Each file is checked
 * against the size limit and the blocked types, then uploads on its own with
 * its own progress; a failed one can be tried again. `uploaded` is what the
 * message sends. The composer and the New conversation view share this.
 */
export function useMessageAttachments(initial: Attachment[]) {
  const { t } = useTranslation();
  const uploadAttachment = useUploadAttachment();
  const [files, setFiles] = useState<PickedFile[]>(() => initial.map(fromAttachment));
  // Files that were refused before uploading, one line each.
  const [refusals, setRefusals] = useState<string[]>([]);

  function change(key: string, patch: Partial<PickedFile>) {
    setFiles((current) => current.map((picked) => (picked.key === key ? { ...picked, ...patch } : picked)));
  }

  async function upload(key: string, file: File) {
    change(key, { status: "uploading", progress: 0, error: null });
    try {
      const attachment = await uploadAttachment.mutateAsync({ file, onProgress: (progress) => change(key, { progress }) });
      change(key, { status: "ready", progress: 1, attachment });
    } catch (error) {
      change(key, { status: "failed", error: errorMessage(error, t("attachments.uploadFailed", { name: file.name })) });
    }
  }

  function refusalFor(file: File): string | null {
    const problem = attachmentProblem(file);
    if (problem === "blocked") {
      return t("attachments.blocked", { name: file.name });
    }
    if (problem === "tooLarge") {
      return t("attachments.tooLarge", { name: file.name, limit: formatBytes(MAX_ATTACHMENT_BYTES) });
    }
    return null;
  }

  /** Adds the files that are allowed and starts uploading them; says which ones weren't. */
  function add(picked: File[]) {
    const accepted: PickedFile[] = [];
    const refused: string[] = [];
    for (const file of picked) {
      const refusal = refusalFor(file);
      if (refusal) {
        refused.push(refusal);
      } else {
        accepted.push(fromFile(file));
      }
    }
    setRefusals(refused);
    setFiles((current) => [...current, ...accepted]);
    for (const entry of accepted) {
      if (entry.file) {
        void upload(entry.key, entry.file);
      }
    }
  }

  function remove(key: string) {
    setFiles((current) => current.filter((picked) => picked.key !== key));
  }

  function retry(key: string) {
    const picked = files.find((candidate) => candidate.key === key);
    if (picked?.file) {
      void upload(key, picked.file);
    }
  }

  /** After sending: the message took the files. Also clears the refusals. */
  function clear() {
    setFiles([]);
    setRefusals([]);
  }

  /** Puts files back after a send failed. */
  function restore(attachments: Attachment[]) {
    setFiles(attachments.map(fromAttachment));
  }

  const uploading = files.some((picked) => picked.status === "uploading");
  const failed = files.some((picked) => picked.status === "failed");

  return { files, refusals, add, remove, retry, clear, restore, uploaded: uploadedAttachments(files), uploading, failed };
}

export type MessageAttachments = ReturnType<typeof useMessageAttachments>;
