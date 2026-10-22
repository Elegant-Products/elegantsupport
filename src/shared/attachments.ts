/**
 * What an agent may attach to a reply, note or new conversation. The
 * composer checks a file before uploading it, and the Worker checks it again
 * when it arrives, so both refuse the same files.
 */

/** The largest file that can be attached: 20 MB. */
export const MAX_ATTACHMENT_BYTES = 20 * 1024 * 1024;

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
