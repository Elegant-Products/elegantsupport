import { readStored, removeStored, writeStored } from "./widget-storage";

/**
 * The customer's open chat, kept in the browser so the website's next page picks it up
 * again: its token, the last reply they saw (what came after it is unread) and the last
 * reply whose pop-up they closed. Forgotten when the chat ends.
 */
export interface ChatMemory {
  token: string;
  seenReplyId: string | null;
  dismissedReplyId: string | null;
}

function storageKey(embedKey: string): string {
  return `elegantsupport-chat:${embedKey}`;
}

export function readChatMemory(embedKey: string): ChatMemory | null {
  const stored = readStored(storageKey(embedKey));
  if (stored === null) {
    return null;
  }
  try {
    return JSON.parse(stored) as ChatMemory;
  } catch {
    return null;
  }
}

function writeChatMemory(embedKey: string, memory: ChatMemory): void {
  writeStored(storageKey(embedKey), JSON.stringify(memory));
}

/** Remembers the chat with this token. One it already knows keeps what was seen. */
export function rememberChat(embedKey: string, token: string): void {
  if (readChatMemory(embedKey)?.token !== token) {
    writeChatMemory(embedKey, { token, seenReplyId: null, dismissedReplyId: null });
  }
}

/** Remembers what the customer saw or closed. Nothing to do when no chat is kept. */
export function updateChatMemory(embedKey: string, change: Partial<Omit<ChatMemory, "token">>): void {
  const memory = readChatMemory(embedKey);
  if (memory) {
    writeChatMemory(embedKey, { ...memory, ...change });
  }
}

export function forgetChat(embedKey: string): void {
  removeStored(storageKey(embedKey));
}
