import { replyGoesByEmail } from "./signature";
import type { LiveChat, NewMessageInput } from "./types";

/**
 * What an agent may attach to a reply, note or new conversation. The
 * composer checks a file before uploading it, and the Worker checks it again
 * when it arrives, so both refuse the same files.
 */

/** The largest file that can be attached: 20 MB. */
export const MAX_ATTACHMENT_BYTES = 20 * 1024 * 1024;

/**
 * The most a reply that goes by email can carry in files, all together: 7 MB.
 * Postmark takes a whole email up to 10 MB, and files grow by about a third once
 * encoded for email.
 */
export const MAX_EMAIL_ATTACHMENTS_BYTES = 7 * 1024 * 1024;

/** Programs and scripts that would run if the customer opened them. They can't be attached. */
const BLOCKED_EXTENSIONS = new Set([
  "exe",
  "msi",
  "bat",
  "cmd",
  "com",
  "scr",
  "pif",
  "cpl",
  "vbs",
  "vbe",
  "js",
  "jse",
  "wsf",
  "wsh",
  "ps1",
  "psm1",
  "sh",
  "bash",
  "app",
  "dmg",
  "pkg",
  "jar",
  "apk",
  "deb",
  "rpm",
  "reg",
  "lnk",
]);

const BLOCKED_CONTENT_TYPES = new Set([
  "application/x-msdownload",
  "application/x-msdos-program",
  "application/x-ms-installer",
  "application/x-sh",
  "application/x-bat",
  "application/java-archive",
  "application/vnd.android.package-archive",
]);

/** The file name's extension, lowercased and without the dot. Empty when it has none. */
export function extensionOf(fileName: string): string {
  const dot = fileName.lastIndexOf(".");
  if (dot === -1) {
    return "";
  }
  return fileName.slice(dot + 1).toLowerCase();
}

/** Why a file can't be attached: it's over the size limit, or it's a program. */
export type AttachmentProblem = "tooLarge" | "blocked";

interface FileFacts {
  name: string;
  size: number;
  type: string;
}

/** The files are more than one email can carry together (MAX_EMAIL_ATTACHMENTS_BYTES). */
function tooLargeForOneEmail(files: { sizeBytes: number }[]): boolean {
  let total = 0;
  for (const file of files) {
    total += file.sizeBytes;
  }
  return total > MAX_EMAIL_ATTACHMENTS_BYTES;
}

/**
 * A reply that goes by email can carry only so much in files, all together; a note or
 * a reply the customer reads in the live chat can carry more. The Worker (domain/replies.ts) and the mock both ask.
 */
export function tooLargeForItsEmail(kind: NewMessageInput["kind"], chat: LiveChat | null, files: { sizeBytes: number }[]): boolean {
  if (kind !== "reply" || !replyGoesByEmail(chat)) {
    return false;
  }
  return tooLargeForOneEmail(files);
}

/** What the Worker (and the mock) answer when a reply by email has too much in files. */
export const TOO_LARGE_FOR_ONE_EMAIL_MESSAGE = `A reply by email can carry up to ${MAX_EMAIL_ATTACHMENTS_BYTES / (1024 * 1024)} MB of files in all. Remove some files, or share them as a link.`;

/** Why this file can't be attached, or null when it can. */
export function attachmentProblem(file: FileFacts): AttachmentProblem | null {
  const blockedByName = BLOCKED_EXTENSIONS.has(extensionOf(file.name));
  const blockedByType = BLOCKED_CONTENT_TYPES.has(file.type.toLowerCase());
  if (blockedByName || blockedByType) {
    return "blocked";
  }
  if (file.size > MAX_ATTACHMENT_BYTES) {
    return "tooLarge";
  }
  return null;
}
