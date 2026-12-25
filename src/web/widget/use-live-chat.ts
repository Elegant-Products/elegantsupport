import { useEffect, useMemo, useRef, useState } from "react";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import type { SatisfactionScore, WidgetAttachment, WidgetChat, WidgetChatEvent, WidgetChatLine } from "../../shared/types";
import type { ChatConversation, ChatEntry, DownloadFile, ResumedChat, UploadFile } from "./chat-conversation";
import { forgetChat, rememberChat } from "./chat-memory";
import type { TurnstileToken } from "./turnstile-check";
import { keepVisitorToken, readVisitorToken } from "./visitor-memory";
import { failureText, type WidgetApi } from "./widget-api";

/**
 * A real chat through the Worker's public widget API. The first message starts the
 * chat (with the email from the details step); after that the widget listens to the
 * chat's event stream and fetches the chat again whenever it changes. A chat picked up
 * again starts with its token and lines.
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
  api: WidgetApi;
  embedKey: string;
  /** From the details step; empty when the widget doesn't ask. */
  email: string;
  /** The spam check's token, while spam protection is on: starting the chat needs one. Null when there's no check. */
  turnstile: TurnstileToken | null;
  /** A chat picked up again; null starts a new one with the first message. */
  resume: ResumedChat | null;
  /** The widget's "Let customers attach files" setting. Files can be attached once the first message started the chat. */
  filesAllowed: boolean;
}

/** A live chat, and whether it has started (the spam check then goes away). */
export interface LiveChat extends ChatConversation {
  started: boolean;
}

export function useLiveChat({ api, embedKey, email, turnstile, resume, filesAllowed }: LiveChatOptions): LiveChat {
  const { t } = useTranslation("widget");
  const [chat, setChat] = useState<WidgetChat | null>(resume?.chat ?? null);
  const [pending, setPending] = useState<PendingMessage[]>([]);
  const [typingAuthor, setTypingAuthor] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [endedByMe, setEndedByMe] = useState(false);
  const [token, setToken] = useState<string | null>(resume?.token ?? null);
  const typingSentAt = useRef(0);

  function describe(failure: unknown): string {
    return failureText(failure, t("chat.failed"));
  }

  // The website's next page picks the chat up again, until it ends.
  const ended = endedByMe || chat?.status === "ended";
  useEffect(() => {
    if (!token) {
      return;
    }
    if (ended) {
      forgetChat(embedKey);
      return;
    }
    rememberChat(embedKey, token);
  }, [embedKey, token, ended]);

  // Listen while the chat is on the page, shown or not; leaving the page closes the stream, which shows the customer offline.
  useEffect(() => {
    if (!token) {
      return;
    }
    const chatToken = token;
    const stop = new AbortController();
    // A failed fetch is left alone: the next change fetches again.
    function fetchChat() {
      api.getChat(chatToken).then(setChat, () => undefined);
    }
    function onEvent(event: WidgetChatEvent) {
      if (event.type === "agent_typing") {
        setTypingAuthor(event.agentName);
        return;
      }
      fetchChat();
    }
    void api.listenToChat(chatToken, onEvent, fetchChat, stop.signal);
    return () => stop.abort();
  }, [api, token]);

  function showResult(next: WidgetChat) {
    setChat(next);
    setPending([]);
    setError(null);
  }

  /** The first message starts the chat; later ones go to it. */
  function deliver(text: string, attachments: WidgetAttachment[]): Promise<WidgetChat> {
    if (token) {
      return api.sendChatMessage(token, { body: text, attachmentIds: attachmentIdsOf(attachments) });
    }
    const turnstileToken = turnstile?.token ?? null;
    const visitorToken = readVisitorToken(embedKey);
    return api.startChat({ embedKey, name: "", email, message: text, turnstileToken, visitorToken }).then((session) => {
      keepVisitorToken(embedKey, session.visitorToken);
      setToken(session.token);
      return session.chat;
    });
  }

  /** Before the chat starts, the spam check must have passed. */
  function waitingForCheck(): boolean {
    return token === null && turnstile !== null && turnstile.token === null;
  }

  async function send(text: string, attachments: WidgetAttachment[]): Promise<boolean> {
    if (waitingForCheck()) {
      setError(t("check.waiting"));
      return false;
    }
    setPending((current) => [...current, { text, attachments }]);
    typingSentAt.current = 0;
    try {
      showResult(await deliver(text, attachments));
      return true;
    } catch (failure) {
      setPending([]);
      setError(describe(failure));
      // A failed start spent its token, or had it refused: the next try needs a fresh one.
      if (token === null) {
        turnstile?.renew();
      }
      return false;
    }
  }

  /** Best effort: a lost typing signal only means the dashboard shows it a moment late. */
  function setTyping(typing: boolean) {
    if (!token) {
      return;
    }
    const now = Date.now();
    if (typing && now - typingSentAt.current < TYPING_REPEAT_MS) {
      return;
    }
    typingSentAt.current = typing ? now : 0;
    api.setTyping(token, typing).catch(() => undefined);
  }

  function end() {
    setEndedByMe(true);
    if (token) {
      api.endChat(token).catch(() => undefined);
    }
  }

  async function rate(score: SatisfactionScore, comment: string): Promise<void> {
    if (!token) {
      return;
    }
    try {
      await api.rateChat(token, { score, comment });
    } catch (failure) {
      throw new Error(describe(failure));
    }
  }

  const entries = useMemo(() => entriesFor(chat, pending, t), [chat, pending, t]);
  const endedByTeam = chat !== null && chat.status === "ended" && !endedByMe;
  let downloadFile: DownloadFile | null = null;
  let uploadFile: UploadFile | null = null;
  if (token) {
    const chatToken = token;
    downloadFile = (attachment) => api.downloadChatAttachment(chatToken, attachment.id);
    if (filesAllowed) {
      uploadFile = (file) => api.uploadChatFile(chatToken, file);
    }
  }
  return {
    conversationId: chat?.conversationId ?? null,
    entries,
    typingAuthor,
    error,
    endedByTeam,
    send,
    setTyping,
    end,
    rate,
    downloadFile,
    uploadFile,
    started: token !== null,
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

/** The chat as the transcript shows it: "someone will be with you" first, then the chat, then messages still on their way. */
function entriesFor(chat: WidgetChat | null, pending: PendingMessage[], t: TFunction<"widget">): ChatEntry[] {
  const entries: ChatEntry[] = [{ kind: "event", id: "waiting", text: t("chat.waiting") }];
  entries.push(...entriesOf(chat?.lines ?? [], t));
  for (let index = 0; index < pending.length; index += 1) {
    entries.push({ kind: "customer", id: `pending-${index}`, text: pending[index].text, attachments: pending[index].attachments });
  }
  return entries;
}
