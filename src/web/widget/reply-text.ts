import type { ChatEntry } from "./chat-conversation";

/** A message in a line or two, for the open chat's card and the pop-up. A message of files alone shows the first file's name. */
export function messagePreview(entry: ChatEntry): string {
  if (entry.kind === "event" || entry.text.trim() !== "") {
    return entry.text;
  }
  return entry.attachments[0]?.fileName ?? "";
}
