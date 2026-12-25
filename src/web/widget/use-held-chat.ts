import { useCallback, useEffect, useState } from "react";
import type { Id } from "../../shared/types";
import type { ChatEntry, ResumedChat } from "./chat-conversation";
import { forgetChat, readChatMemory, updateChatMemory } from "./chat-memory";
import { WidgetApiError } from "./widget-api";
import type { WidgetChatMode } from "./widget-source";

/**
 * The customer's one chat, kept going whatever the widget shows. Leaving the chat's screen
 * or closing the widget only hides it, so its connection stays open, replies keep arriving
 * and the ones not seen yet are counted. On the website's next page it is picked up again
 * from the browser's memory (chat-memory.ts).
 */

export type ChatReply = Extract<ChatEntry, { kind: "agent" }>;

/** What the chat's screen reports about the conversation in it. */
export interface ChatProgress {
  entries: ChatEntry[];
  /** Null until a live chat starts, and in the preview's simulated one. */
  conversationId: Id | null;
}

interface ChatScreen {
  /** A new number for every chat, so each one starts with a fresh screen. */
  key: number;
  resume: ResumedChat | null;
}

export interface HeldChat {
  /** The chat's screen to keep on the page, shown or hidden; null when there's no chat. */
  screen: ChatScreen | null;
  /** The customer is on the chat's screen, rather than on another one. */
  shown: boolean;
  /** The customer has written: there is a conversation to come back to. */
  started: boolean;
  entries: ChatEntry[];
  conversationId: Id | null;
  latestReply: ChatReply | null;
  /** Replies the customer hasn't seen. */
  unread: number;
  /** The reply to pop up while the widget is closed; null when there's none, or its pop-up was closed. */
  replyToPopUp: ChatReply | null;
  /** Goes to the open chat, or to a new one. */
  show: () => void;
  /** Goes to a chat picked up from the visitor's conversations, in place of the one here. */
  showResumed: (chat: ResumedChat) => void;
  /** Leaves the chat's screen. A chat that has started carries on. */
  leave: () => void;
  /** The chat is over and the customer is done with it. */
  finish: () => void;
  dismissPopUp: () => void;
  onProgress: (progress: ChatProgress | null) => void;
}

function repliesIn(entries: ChatEntry[]): ChatReply[] {
  const replies: ChatReply[] = [];
  for (const entry of entries) {
    if (entry.kind === "agent") {
      replies.push(entry);
    }
  }
  return replies;
}

/** The replies after the last one seen; all of them when none was. */
function countUnread(replies: ChatReply[], seenReplyId: string | null): number {
  const seenIndex = replies.findIndex((reply) => reply.id === seenReplyId);
  return replies.length - (seenIndex + 1);
}

/** The server no longer has the chat, or its token expired. */
function isGone(failure: unknown): boolean {
  return failure instanceof WidgetApiError && (failure.status === 401 || failure.status === 404);
}

interface HeldChatOptions {
  mode: WidgetChatMode;
  widgetOpen: boolean;
  /** The chat sits beside the other screens, so it is always there. */
  sideBySide: boolean;
}

export function useHeldChat({ mode, widgetOpen, sideBySide }: HeldChatOptions): HeldChat {
  const embedKey = mode.kind === "live" ? mode.embedKey : null;
  const [screen, setScreen] = useState<ChatScreen | null>(null);
  const [shown, setShown] = useState(false);
  const [progress, setProgress] = useState<ChatProgress | null>(null);
  const [seenReplyId, setSeenReplyId] = useState<string | null>(null);
  const [dismissedReplyId, setDismissedReplyId] = useState<string | null>(null);

  /** A new chat's screen, unless there is a chat already. */
  const ensureScreen = useCallback(() => {
    setScreen((current) => current ?? { key: 1, resume: null });
  }, []);

  // The chat from the website's previous page, if it is still open.
  useEffect(() => {
    if (mode.kind !== "live") {
      return;
    }
    const memory = readChatMemory(mode.embedKey);
    if (!memory) {
      return;
    }
    let current = true;
    mode.api.getChat(memory.token).then(
      (chat) => {
        if (chat.status === "ended") {
          forgetChat(mode.embedKey);
          return;
        }
        if (!current) {
          return;
        }
        setSeenReplyId(memory.seenReplyId);
        setDismissedReplyId(memory.dismissedReplyId);
        // The customer may have started another chat while this one loaded.
        setScreen((existing) => existing ?? { key: 1, resume: { token: memory.token, chat } });
      },
      (failure) => {
        if (isGone(failure)) {
          forgetChat(mode.embedKey);
        }
      },
    );
    return () => {
      current = false;
    };
  }, [mode]);

  const entries = progress?.entries ?? [];
  const isResumed = screen !== null && screen.resume !== null;
  const started = isResumed || entries.some((entry) => entry.kind === "customer");
  const wanted = shown || sideBySide || started;

  // A chat nobody wrote in goes when the customer leaves it; side by side, there is always one.
  useEffect(() => {
    if (wanted) {
      ensureScreen();
    }
    if (!wanted && screen !== null) {
      setScreen(null);
    }
  }, [wanted, screen, ensureScreen]);

  const replies = repliesIn(entries);
  const latestReply = replies[replies.length - 1] ?? null;
  const latestReplyId = latestReply?.id ?? null;
  const onScreen = widgetOpen && (shown || sideBySide);

  useEffect(() => {
    if (!onScreen || latestReplyId === null) {
      return;
    }
    setSeenReplyId(latestReplyId);
    if (embedKey !== null) {
      updateChatMemory(embedKey, { seenReplyId: latestReplyId });
    }
  }, [onScreen, latestReplyId, embedKey]);

  let unread = 0;
  if (started && !onScreen) {
    unread = countUnread(replies, seenReplyId);
  }
  let replyToPopUp: ChatReply | null = null;
  if (!widgetOpen && unread > 0 && latestReplyId !== dismissedReplyId) {
    replyToPopUp = latestReply;
  }

  function dismissPopUp() {
    setDismissedReplyId(latestReplyId);
    if (embedKey !== null) {
      updateChatMemory(embedKey, { dismissedReplyId: latestReplyId });
    }
  }

  function show() {
    ensureScreen();
    setShown(true);
  }

  function showResumed(chat: ResumedChat) {
    setScreen((current) => ({ key: (current?.key ?? 0) + 1, resume: chat }));
    setShown(true);
  }

  function finish() {
    setShown(false);
    setProgress(null);
    setScreen(null);
  }

  return {
    screen,
    shown,
    started,
    entries,
    conversationId: progress?.conversationId ?? null,
    latestReply,
    unread,
    replyToPopUp,
    show,
    showResumed,
    leave: () => setShown(false),
    finish,
    dismissPopUp,
    onProgress: setProgress,
  };
}
