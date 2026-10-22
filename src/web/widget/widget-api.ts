import type {
  Id,
  WidgetArticle,
  WidgetArticleSummary,
  WidgetAiAnswer,
  WidgetAiQuestion,
  WidgetChat,
  WidgetChatEvent,
  WidgetChatRating,
  WidgetChatSession,
  WidgetChatStart,
  WidgetConfig,
  WidgetContactMessage,
} from "../../shared/types";
import { TURNSTILE_FRAME_PATH } from "../../shared/widget";

/**
 * The widget's own calls to the Worker's public widget API. Not the dashboard's
 * ApiClient: no cookie (the embed key, then a chat's session token), and errors
 * stay in the widget. widget.js points it at the helpdesk it was loaded from; the
 * dashboard's demo, which runs inside the helpdesk, at its own /api.
 */

const RECONNECT_MS = 3_000;

/** A call that failed. The message is the server's sentence, or null when the server couldn't be reached. */
export class WidgetApiError extends Error {
  constructor(readonly serverMessage: string | null) {
    super(serverMessage ?? "The help desk couldn't be reached.");
  }
}

/** What to tell the customer about a failed call: the server's own sentence when it sent one, or the fallback. */
export function failureText(failure: unknown, fallback: string): string {
  if (failure instanceof WidgetApiError && failure.serverMessage) {
    return failure.serverMessage;
  }
  return fallback;
}

type Method = "GET" | "POST";

export type WidgetApi = ReturnType<typeof createWidgetApi>;

/** The API at `apiBase`, like "https://help.example.com/api" or "/api". */
export function createWidgetApi(apiBase: string) {
  async function call<Result>(method: Method, path: string, token: string | null, body?: unknown): Promise<Result> {
    const headers: Record<string, string> = { Accept: "application/json" };
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
    const init: RequestInit = { method, headers };
    if (body !== undefined) {
      headers["Content-Type"] = "application/json";
      init.body = JSON.stringify(body);
    }
    let response: Response;
    try {
      response = await fetch(`${apiBase}${path}`, init);
    } catch {
      throw new WidgetApiError(null);
    }
    if (!response.ok) {
      const answer = (await response.json().catch(() => ({}))) as { message?: string };
      throw new WidgetApiError(answer.message ?? null);
    }
    if (response.status === 204) {
      return undefined as Result;
    }
    return (await response.json()) as Result;
  }

  function withKey(path: string, embedKey: string, extra: Record<string, string> = {}): string {
    const query = new URLSearchParams({ key: embedKey, ...extra });
    return `${path}?${query.toString()}`;
  }

  /** The spam check's frame for the page the widget is on (routes/turnstile-frame.ts), as a full address. */
  function turnstileFrameUrl(embedKey: string): string {
    const url = new URL(`${apiBase}${TURNSTILE_FRAME_PATH}`, window.location.href);
    url.searchParams.set("key", embedKey);
    url.searchParams.set("origin", window.location.origin);
    return url.toString();
  }

  return {
    turnstileFrameUrl,
    config: (embedKey: string) => call<WidgetConfig>("GET", withKey("/widget/config", embedKey), null),
    suggestArticles: (embedKey: string, question: string) => call<WidgetArticleSummary[]>("GET", withKey("/widget/articles", embedKey, { q: question }), null),
    getArticle: (embedKey: string, articleId: Id) => call<WidgetArticle>("GET", withKey(`/widget/articles/${encodeURIComponent(articleId)}`, embedKey), null),
    sendMessage: (message: WidgetContactMessage) => call<void>("POST", "/widget/conversations", null, message),
    askAi: (input: WidgetAiQuestion) => call<WidgetAiAnswer>("POST", "/widget/answers", null, input),

    startChat: (input: WidgetChatStart) => call<WidgetChatSession>("POST", "/widget/chats", null, input),
    getChat: (token: string) => call<WidgetChat>("GET", "/widget/chat", token),
    sendChatMessage: (token: string, body: string) => call<WidgetChat>("POST", "/widget/chat/messages", token, { body }),
    setTyping: (token: string, typing: boolean) => call<void>("POST", "/widget/chat/typing", token, { typing }),
    endChat: (token: string) => call<WidgetChat>("POST", "/widget/chat/end", token, {}),
    rateChat: (token: string, rating: WidgetChatRating) => call<WidgetChat>("POST", "/widget/chat/rating", token, rating),
    listenToChat: (token: string, onEvent: (event: WidgetChatEvent) => void, onReconnect: () => void, signal: AbortSignal) =>
      listenToChat(apiBase, token, onEvent, onReconnect, signal),
  };
}

// ---------- The chat's event stream ----------

/** The "chat" messages in a chunk of Server-Sent Events text; keep-alive comments are skipped. */
function chatEventsIn(blocks: string[]): WidgetChatEvent[] {
  const events: WidgetChatEvent[] = [];
  for (const block of blocks) {
    const lines = block.split("\n");
    const isChatEvent = lines.includes("event: chat");
    const dataLine = lines.find((line) => line.startsWith("data: "));
    if (isChatEvent && dataLine) {
      events.push(JSON.parse(dataLine.slice("data: ".length)) as WidgetChatEvent);
    }
  }
  return events;
}

/** The chat expired, or this site may not use it: listening again won't help. */
function isRefused(status: number): boolean {
  return status === 401 || status === 403 || status === 404;
}

/**
 * Reads one connection until it ends; false when the server refused it for good.
 * EventSource can't send the token, so this reads the stream with fetch.
 */
async function readStream(apiBase: string, token: string, onEvent: (event: WidgetChatEvent) => void, signal: AbortSignal): Promise<boolean> {
  const response = await fetch(`${apiBase}/widget/chat/events`, { headers: { Authorization: `Bearer ${token}` }, signal });
  if (isRefused(response.status)) {
    return false;
  }
  if (!response.ok || !response.body) {
    return true;
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) {
      return true;
    }
    buffer += decoder.decode(value, { stream: true });
    const blocks = buffer.split("\n\n");
    buffer = blocks.pop() ?? "";
    for (const event of chatEventsIn(blocks)) {
      onEvent(event);
    }
  }
}

/**
 * Listens for changes to the chat and a teammate typing, reconnecting when the
 * connection drops, until `signal` aborts or the server refuses the chat. `onReconnect` runs after each reconnect,
 * so the caller can fetch whatever changed in between.
 */
async function listenToChat(
  apiBase: string,
  token: string,
  onEvent: (event: WidgetChatEvent) => void,
  onReconnect: () => void,
  signal: AbortSignal,
): Promise<void> {
  let firstConnection = true;
  while (!signal.aborted) {
    if (!firstConnection) {
      onReconnect();
    }
    firstConnection = false;
    try {
      const keepListening = await readStream(apiBase, token, onEvent, signal);
      if (!keepListening) {
        return;
      }
    } catch {
      // Dropped or aborted; try again below unless we're done.
    }
    if (!signal.aborted) {
      await new Promise((resolve) => setTimeout(resolve, RECONNECT_MS));
    }
  }
}
