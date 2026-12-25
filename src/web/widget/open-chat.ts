import type { WidgetChat } from "../../shared/types";
import type { ResumedChat } from "./chat-conversation";
import { forgetChat, readChatMemory, rememberChat, updateChatMemory, type ChatMemory } from "./chat-memory";
import { readVisitorToken } from "./visitor-memory";
import { WidgetApiError } from "./widget-api";
import type { LiveWidget } from "./widget-source";

/**
 * The customer's open chat, found again when a page loads: from the chat the browser
 * remembers, or, when that is missing or its day-long token has expired, from the
 * visitor's conversations.
 */
export interface FoundChat {
  resume: ResumedChat;
  seenReplyId: string | null;
  dismissedReplyId: string | null;
}

/** Set once this browser tab has looked through the visitor's conversations, so not every page of the website asks again. */
function lookedKey(embedKey: string): string {
  return `elegantsupport-looked-for-chat:${embedKey}`;
}

function hasLooked(embedKey: string): boolean {
  try {
    return window.sessionStorage.getItem(lookedKey(embedKey)) !== null;
  } catch {
    // Storage is blocked, so there is no visitor to look for either.
    return true;
  }
}

function markLooked(embedKey: string): void {
  try {
    window.sessionStorage.setItem(lookedKey(embedKey), "1");
  } catch {
    // Storage is blocked.
  }
}

/** The server no longer has the chat, or its token expired. */
function isGone(failure: unknown): boolean {
  return failure instanceof WidgetApiError && (failure.status === 401 || failure.status === 404);
}

/** The last reply before the customer's latest message: they had read that far when they wrote. */
function lastReplySeen(chat: WidgetChat): string | null {
  let lastReplyId: string | null = null;
  let seenReplyId: string | null = null;
  for (const line of chat.lines) {
    if (line.kind === "reply") {
      lastReplyId = line.id;
    }
    if (line.kind === "customer") {
      seenReplyId = lastReplyId;
    }
  }
  return seenReplyId;
}

/** `expired` is what the browser remembered of the chat whose token ran out; null when it remembered none. */
async function findInConversations({ api, embedKey }: LiveWidget, expired: ChatMemory | null): Promise<FoundChat | null> {
  const visitorToken = readVisitorToken(embedKey);
  if (visitorToken === null) {
    return null;
  }
  const history = await api.listConversations(visitorToken);
  markLooked(embedKey);
  const open = history.conversations.find((conversation) => conversation.chatOpen);
  if (!open) {
    return null;
  }
  const { token, chat } = await api.resumeChat(visitorToken, open.id);
  const seenReplyId = expired?.seenReplyId ?? lastReplySeen(chat);
  const dismissedReplyId = expired?.dismissedReplyId ?? null;
  rememberChat(embedKey, token);
  updateChatMemory(embedKey, { seenReplyId, dismissedReplyId });
  return { resume: { token, chat }, seenReplyId, dismissedReplyId };
}

/** Null when no chat is open. A failed call counts as none: the website's next page tries again. */
export async function findOpenChat(live: LiveWidget): Promise<FoundChat | null> {
  const memory = readChatMemory(live.embedKey);
  try {
    if (memory === null) {
      return hasLooked(live.embedKey) ? null : await findInConversations(live, null);
    }
    const chat = await live.api.getChat(memory.token);
    if (chat.status === "ended") {
      forgetChat(live.embedKey);
      return null;
    }
    return { resume: { token: memory.token, chat }, seenReplyId: memory.seenReplyId, dismissedReplyId: memory.dismissedReplyId };
  } catch (failure) {
    if (memory === null || !isGone(failure)) {
      return null;
    }
  }
  forgetChat(live.embedKey);
  return findInConversations(live, memory).catch(() => null);
}
