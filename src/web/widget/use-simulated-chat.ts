import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { firstName } from "../lib/format";
import type { ChatConversation, ChatEntry } from "./chat-conversation";

/**
 * The replies in the widget's chat preview, simulated: the AI teammate answers
 * first (when it's on), and a teammate joins when the customer asks for a
 * person or sends a second message.
 */

const AI_REPLY_DELAY_MS = 1200;
const TEAMMATE_JOINS_DELAY_MS = 600;
const TEAMMATE_REPLY_DELAY_MS = 2200;
const ASKS_FOR_A_PERSON = /\b(human|person|agent|someone|real|staff)\b/i;
/** The opening entry has id 1; later entries count up from here. */
const FIRST_ENTRY_ID = 100;

interface SimulatedChatOptions {
  aiFirstResponder: boolean;
  /** The teammate who joins. */
  teammateName: string;
}

export function useSimulatedChat({ aiFirstResponder, teammateName }: SimulatedChatOptions): ChatConversation {
  const { t } = useTranslation("widget");
  const [entries, setEntries] = useState<ChatEntry[]>(() => openingEntries());
  const [typingAuthor, setTypingAuthor] = useState<string | null>(null);
  const [teammateJoined, setTeammateJoined] = useState(false);
  const nextId = useRef(FIRST_ENTRY_ID);
  const timers = useRef<number[]>([]);

  function openingEntries(): ChatEntry[] {
    if (aiFirstResponder) {
      return [{ kind: "agent", id: "1", text: t("chat.aiGreeting"), author: t("chat.aiName"), ai: true, attachments: [] }];
    }
    return [{ kind: "event", id: "1", text: t("chat.waiting") }];
  }

  // Stop pending simulated replies when the chat closes.
  useEffect(() => {
    const pending = timers.current;
    return () => {
      for (const timer of pending) {
        window.clearTimeout(timer);
      }
    };
  }, []);

  function newId(): string {
    nextId.current += 1;
    return String(nextId.current);
  }

  function later(run: () => void, delay: number) {
    timers.current.push(window.setTimeout(run, delay));
  }

  function replyAs(author: string, ai: boolean, text: string, delay: number) {
    setTypingAuthor(author);
    later(() => {
      setTypingAuthor(null);
      setEntries((current) => [...current, { kind: "agent", id: newId(), text, author, ai, attachments: [] }]);
    }, delay);
  }

  function bringInTeammate() {
    setTeammateJoined(true);
    setEntries((current) => [...current, { kind: "event", id: newId(), text: t("chat.joined", { name: teammateName }) }]);
    replyAs(teammateName, false, t("chat.teammateReply", { name: firstName(teammateName) }), TEAMMATE_REPLY_DELAY_MS);
  }

  /** Adds the customer's message, then the simulated answer. Nothing to send, so it never fails. */
  async function send(text: string): Promise<boolean> {
    const hasWrittenBefore = entries.some((entry) => entry.kind === "customer");
    setEntries((current) => [...current, { kind: "customer", id: newId(), text, attachments: [] }]);

    if (teammateJoined) {
      replyAs(teammateName, false, t("chat.teammateFollowUp"), TEAMMATE_REPLY_DELAY_MS);
      return true;
    }
    const wantsPerson = ASKS_FOR_A_PERSON.test(text) || hasWrittenBefore;
    if (wantsPerson || !aiFirstResponder) {
      later(bringInTeammate, TEAMMATE_JOINS_DELAY_MS);
      return true;
    }
    replyAs(t("chat.aiName"), true, t("chat.aiReply"), AI_REPLY_DELAY_MS);
    return true;
  }

  // Nothing to send anywhere: the preview's customer can end and rate as they like.
  return {
    entries,
    typingAuthor,
    error: null,
    endedByTeam: false,
    send,
    setTyping: () => {},
    end: () => {},
    rate: () => Promise.resolve(),
    // A simulated chat has no files.
    downloadFile: null,
  };
}
