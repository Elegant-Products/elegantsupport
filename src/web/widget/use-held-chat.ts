import { useEffect, useState } from "react";
import type { Id } from "../../shared/types";
import type { ChatEntry, ChatOpening } from "./chat-conversation";
import { updateChatMemory } from "./chat-memory";
import { findOpenChat } from "./open-chat";
import type { LiveWidget } from "./widget-source";

/**
 * The customer's one chat, started by the form and kept going whatever the widget shows. Leaving the chat's screen
 * or closing the widget only hides it, so its connection stays open, replies keep arriving
 * and the ones not seen yet are counted. On the website's next page it is picked up again
 * (open-chat.ts).
 */

export type ChatReply = Extract<ChatEntry, { kind: "agent" }>;

/** What the chat's screen reports about the conversation in it. */
export interface ChatProgress {
  entries: ChatEntry[];
  /** Null in the preview's simulated chat. */
  conversationId: Id | null;
  /** Ends the chat; null once it is over. */
  end: (() => void) | null;
}

interface ChatScreen {
  /** A new number for every chat, so each one starts with a fresh screen. */
  key: number;
  opening: ChatOpening;
}

export interface HeldChat {
  /** The chat's screen to keep on the page, shown or hidden; null when there's no chat. */
  screen: ChatScreen | null;
  /** The customer is on the chat's screen, rather than on another one. */
  shown: boolean;
  /** There is a chat to come back to. */
  started: boolean;
  entries: ChatEntry[];
  conversationId: Id | null;
  latestReply: ChatReply | null;
  /** Replies the customer hasn't seen. */
  unread: number;
  /** The reply to pop up while the widget is closed; null when there's none, or its pop-up was closed. */
  replyToPopUp: ChatReply | null;
  /** Goes to the open chat. */
  show: () => void;
  /** Goes to a chat that just started, or one picked up from the visitor's conversations, in place of the one here. */
  open: (opening: ChatOpening) => void;
  /** Leaves the chat's screen. The chat carries on. */
  leave: () => void;
  /** An article or another conversation is open where the chat sits beside the other screens. */
  setCovered: (covered: boolean) => void;
  /** The chat is over and the customer is done with it. */
  finish: () => void;
  dismissPopUp: () => void;
  /** Ends the chat, for the header's button; null while there is none to end. */
  end: (() => void) | null;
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

interface HeldChatOptions {
  /** The Worker's API, where an open chat may be found again; null in the settings preview. */
  live: LiveWidget | null;
  widgetOpen: boolean;
  /** The chat sits beside the other screens, in sight unless something covers it. */
  sideBySide: boolean;
}

export function useHeldChat({ live, widgetOpen, sideBySide }: HeldChatOptions): HeldChat {
  const embedKey = live?.embedKey ?? null;
  const [screen, setScreen] = useState<ChatScreen | null>(null);
  const [shown, setShown] = useState(false);
  const [covered, setCovered] = useState(false);
  const [progress, setProgress] = useState<ChatProgress | null>(null);
  const [seenReplyId, setSeenReplyId] = useState<string | null>(null);
  const [dismissedReplyId, setDismissedReplyId] = useState<string | null>(null);

  // The chat from an earlier page or visit, if it is still open.
  useEffect(() => {
    if (live === null) {
      return;
    }
    let current = true;
    void findOpenChat(live).then((found) => {
      if (!found || !current) {
        return;
      }
      setSeenReplyId(found.seenReplyId);
      setDismissedReplyId(found.dismissedReplyId);
      // The customer may have started another chat while this one loaded.
      setScreen((existing) => existing ?? { key: 1, opening: { kind: "live", live, chat: found.resume } });
    });
    return () => {
      current = false;
    };
  }, [live]);

  const entries = progress?.entries ?? [];
  const started = screen !== null;
  const replies = repliesIn(entries);
  const latestReply = replies[replies.length - 1] ?? null;
  const latestReplyId = latestReply?.id ?? null;
  const onScreen = widgetOpen && (shown || (sideBySide && !covered));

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

  function open(opening: ChatOpening) {
    setScreen((current) => ({ key: (current?.key ?? 0) + 1, opening }));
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
    show: () => setShown(true),
    open,
    leave: () => setShown(false),
    setCovered,
    finish,
    dismissPopUp,
    end: progress?.end ?? null,
    onProgress: setProgress,
  };
}
