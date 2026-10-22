/**
 * What a ticket shows in the list under its subject: the first line of the
 * newest reply or customer message. The mock and the Worker both use this.
 */

const PREVIEW_LENGTH = 140;

/** The first line that isn't blank, cut to 140 characters with "…". */
export function firstLine(body: string): string {
  const line = body.split("\n").find((candidate) => candidate.trim() !== "") ?? "";
  if (line.length > PREVIEW_LENGTH) {
    return `${line.slice(0, PREVIEW_LENGTH)}…`;
  }
  return line;
}

/** A message's preview: its first line, or the names of its files when it is only files. */
export function messagePreview(body: string, fileNames: string[]): string {
  if (body.trim() === "" && fileNames.length > 0) {
    return fileNames.join(", ");
  }
  return firstLine(body);
}
