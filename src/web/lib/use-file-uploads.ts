import { useState } from "react";
import { attachmentProblem, MAX_ATTACHMENT_BYTES } from "../../shared/attachments";
import { formatBytes } from "./format";

/**
 * The files on a message being written, for the dashboard's composer and New
 * conversation view, and for the website widget's chat and reply box. Each file is
 * checked against the size limit and the blocked types (shared/attachments.ts), then
 * uploads on its own; a failed one can be tried again or removed. `uploaded` is what
 * the message sends. Each caller brings its own upload call and its own words.
 */

/** Where a file being attached stands: going up, failed, or uploaded and ready to send. */
export type UploadStatus = "uploading" | "failed" | "ready";

/** What every uploaded file tells about itself: the dashboard's Attachment and the widget's WidgetAttachment. */
interface UploadedFacts {
  fileName: string;
  sizeBytes: number;
  contentType: string;
}

/** One file on a message being written. */
export interface PickedFile<Uploaded> {
  key: string;
  fileName: string;
  sizeBytes: number;
  contentType: string;
  status: UploadStatus;
  /** 0 to 1 while uploading. */
  progress: number;
  /** The file itself, to upload again after a failure. Null for a file already uploaded (from a draft, or put back after a failed send). */
  file: File | null;
  /** Set once the upload finishes. */
  attachment: Uploaded | null;
  /** Why the upload failed. */
  error: string | null;
}

/** Uploads one file; reports how much has gone up, 0 to 1, when it can. */
export type UploadOne<Uploaded> = (file: File, onProgress: (progress: number) => void) => Promise<Uploaded>;

/** What to tell the person, in the caller's own strings. */
export interface UploadWords {
  blocked: (fileName: string) => string;
  tooLarge: (fileName: string, limit: string) => string;
  failed: (failure: unknown, fileName: string) => string;
}

interface FileUploadOptions<Uploaded> {
  /** Files already uploaded, like a saved draft's. */
  initial: Uploaded[];
  /** Null while files can't be attached: picking does nothing. */
  upload: UploadOne<Uploaded> | null;
  words: UploadWords;
}

let nextKey = 0;

function newKey(): string {
  nextKey += 1;
  return `picked-${nextKey}`;
}

function fromUploaded<Uploaded extends UploadedFacts>(attachment: Uploaded): PickedFile<Uploaded> {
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

function fromFile<Uploaded>(file: File): PickedFile<Uploaded> {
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

export function useFileUploads<Uploaded extends UploadedFacts>({ initial, upload, words }: FileUploadOptions<Uploaded>) {
  const [files, setFiles] = useState<PickedFile<Uploaded>[]>(() => initial.map(fromUploaded));
  // Files that were refused before uploading, one line each.
  const [refusals, setRefusals] = useState<string[]>([]);

  function change(key: string, patch: Partial<PickedFile<Uploaded>>) {
    setFiles((current) => current.map((picked) => (picked.key === key ? { ...picked, ...patch } : picked)));
  }

  async function send(key: string, file: File, uploadOne: UploadOne<Uploaded>) {
    change(key, { status: "uploading", progress: 0, error: null });
    try {
      const attachment = await uploadOne(file, (progress) => change(key, { progress }));
      change(key, { status: "ready", progress: 1, attachment });
    } catch (failure) {
      change(key, { status: "failed", error: words.failed(failure, file.name) });
    }
  }

  function refusalFor(file: File): string | null {
    const problem = attachmentProblem(file);
    if (problem === "blocked") {
      return words.blocked(file.name);
    }
    if (problem === "tooLarge") {
      return words.tooLarge(file.name, formatBytes(MAX_ATTACHMENT_BYTES));
    }
    return null;
  }

  /** Adds the files that are allowed and starts uploading them; says which ones weren't. */
  function add(picked: File[]) {
    if (upload === null) {
      return;
    }
    const accepted: PickedFile<Uploaded>[] = [];
    const refused: string[] = [];
    for (const file of picked) {
      const refusal = refusalFor(file);
      if (refusal) {
        refused.push(refusal);
      } else {
        accepted.push(fromFile<Uploaded>(file));
      }
    }
    setRefusals(refused);
    setFiles((current) => [...current, ...accepted]);
    for (const entry of accepted) {
      if (entry.file) {
        void send(entry.key, entry.file, upload);
      }
    }
  }

  function remove(key: string) {
    setFiles((current) => current.filter((picked) => picked.key !== key));
  }

  function retry(key: string) {
    const picked = files.find((candidate) => candidate.key === key);
    if (picked?.file && upload) {
      void send(key, picked.file, upload);
    }
  }

  /** After sending: the message took the files. Also clears the refusals. */
  function clear() {
    setFiles([]);
    setRefusals([]);
  }

  /** Puts files back after a send failed, ahead of any picked since. */
  function restore(attachments: Uploaded[]) {
    setFiles((current) => [...attachments.map(fromUploaded), ...current]);
  }

  const uploaded: Uploaded[] = [];
  let uploading = false;
  let failed = false;
  for (const picked of files) {
    if (picked.attachment) {
      uploaded.push(picked.attachment);
    }
    if (picked.status === "uploading") {
      uploading = true;
    }
    if (picked.status === "failed") {
      failed = true;
    }
  }

  return { files, refusals, add, remove, retry, clear, restore, uploaded, uploading, failed };
}
