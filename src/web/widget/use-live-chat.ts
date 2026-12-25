import { useEffect, useMemo, useRef, useState } from "react";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import type { SatisfactionScore, WidgetAttachment, WidgetChat, WidgetChatEvent, WidgetChatLine } from "../../shared/types";
import type { ChatConversation, ChatEntry, ResumedChat, UploadFile } from "./chat-conversation";
import { forgetChat, rememberChat } from "./chat-memory";
import { failureText } from "./widget-api";
import type { LiveWidget } from "./widget-source";

/**
 * A real chat through the Worker's public widget API, from its token and the lines it has
 * so far: just started by the form, or picked up again. The widget listens to the chat's
 * event stream and fetches the chat again whenever it changes.
 */

/** A message on its way: shown in the transcript until the chat comes back with it. */
interface PendingMessage {
  text: string;
  attachments: WidgetAttachment[];
}

export function attachmentIdsOf(attachments: WidgetAttachment[]): string[] {
  const ids: string[] = [];
  for (const attachment of attachments) {
    ids.push(attachment.id);
  }
  return ids;
}

/** "Marco is typing" in the dashboard is sent at most this often while the customer writes. */
const TYPING_REPEAT_MS = 3_000;

interface LiveChatOptions {
  live: LiveWidget;
  opened: ResumedChat;
  /** The widget's "Let customers attach files" setting. */
  filesAllowed: boolean;
  /** Decides what the first line tells the customer to expect. */
  teamOnline: boolean;
}

export function useLiveChat({ live, opened, filesAllowed, teamOnline }: LiveChatOptions): ChatConversation {
  const { t } = useTranslation("widget");
  const { api, embedKey } = live;
  const { token } = opened;
  const [chat, setChat] = useState<WidgetChat>(opened.chat);
  const [pending, setPending] = useState<PendingMessage[]>([]);
  const [typingAuthor, setTypingAuthor] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [endedByMe, setEndedByMe] = useState(false);
  const typingSentAt = useRef(0);

  function describe(failure: unknown): string {
    return failureText(failure, t("chat.failed"));
  }

  // The website's next page picks the chat up again, until it ends.
  const ended = endedByMe || chat.status === "ended";
  useEffect(() => {
    if (ended) {
      forgetChat(embedKey);
      return;
    }
    rememberChat(embedKey, token);
  }, [embedKey, token, ended]);

  // Listen while the chat is on the page, shown or not; leaving the page closes the stream, which shows the customer offline.
  useEffect(() => {
    const stop = new AbortController();
    // A failed fetch is left alone: the next change fetches again.
    function fetchChat() {
      api.getChat(token).then(setChat, () => undefined);
    }
    function onEvent(event: WidgetChatEvent) {
      if (event.type === "agent_typing") {
        setTypingAuthor(event.agentName);
        return;
      }
      fetchChat();
    }
    void api.listenToChat(token, onEvent, fetchChat, stop.signal);
    return () => stop.abort();
  }, [api, token]);

  async function send(text: string, attachments: WidgetAttachment[]): Promise<boolean> {
    setPending((current) => [...current, { text, attachments }]);
    typingSentAt.current = 0;
    try {
      setChat(await api.sendChatMessage(token, { body: text, attachmentIds: attachmentIdsOf(attachments) }));
      setPending([]);
      setError(null);
      return true;
    } catch (failure) {
      setPending([]);
      setError(describe(failure));
      return false;
    }
  }

  /** Best effort: a lost typing signal only means the dashboard shows it a moment late. */
  function setTyping(typing: boolean) {
    const now = Date.now();
    if (typing && now - typingSentAt.current < TYPING_REPEAT_MS) {
      return;
    }
    typingSentAt.current = typing ? now : 0;
    api.setTyping(token, typing).catch(() => undefined);
  }

  function end() {
    setEndedByMe(true);
    api.endChat(token).catch(() => undefined);
  }

  async function rate(score: SatisfactionScore, comment: string): Promise<void> {
    try {
      await api.rateChat(token, { score, comment });
    } catch (failure) {
      throw new Error(describe(failure));
    }
  }

  const firstLine = teamOnline ? t("chat.waiting") : t("chat.waitingAway");
  const entries = useMemo(() => entriesFor(firstLine, chat, pending, t), [firstLine, chat, pending, t]);
  let uploadFile: UploadFile | null = null;
  if (filesAllowed) {
    uploadFile = (file) => api.uploadChatFile(token, file);
  }
  return {
    conversationId: chat.conversationId,
    entries,
    typingAuthor,
    error,
    endedByTeam: chat.status === "ended" && !endedByMe,
    send,
    setTyping,
    end,
    rate,
    downloadFile: (attachment) => api.downloadChatAttachment(token, attachment.id),
    uploadFile,
  };
}

function eventText(line: WidgetChatLine, t: TFunction<"widget">): string {
  if (line.event === "joined") {
    return t("chat.joined", { name: line.authorName });
  }
  return t("chat.endedTitle");
}

/** A conversation's lines as the transcript shows them: here, and in an old conversation opened from the visitor's list. */
export function entriesOf(lines: WidgetChatLine[], t: TFunction<"widget">): ChatEntry[] {
  const entries: ChatEntry[] = [];
  for (const line of lines) {
    if (line.kind === "customer") {
      entries.push({ kind: "customer", id: line.id, text: line.body, attachments: line.attachments });
    } else if (line.kind === "reply") {
      entries.push({
        kind: "agent",
        id: line.id,
        text: line.body,
        author: line.authorName,
        ai: line.ai,
        photoUrl: line.authorPhotoUrl,
        attachments: line.attachments,
      });
    } else {
      entries.push({ kind: "event", id: line.id, text: eventText(line, t) });
    }
  }
  return entries;
}

/** The chat as the transcript shows it: what to expect first, then the chat, then messages still on their way. */
function entriesFor(firstLine: string, chat: WidgetChat, pending: PendingMessage[], t: TFunction<"widget">): ChatEntry[] {
  const entries: ChatEntry[] = [{ kind: "event", id: "waiting", text: firstLine }];
  entries.push(...entriesOf(chat.lines, t));
  for (let index = 0; index < pending.length; index += 1) {
    entries.push({ kind: "customer", id: `pending-${index}`, text: pending[index].text, attachments: pending[index].attachments });
  }
  return entries;
}
