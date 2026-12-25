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
  WidgetCollection,
  WidgetConfig,
  WidgetContactMessage,
  WidgetContactSent,
  WidgetConversation,
  WidgetAttachment,
  WidgetMessageInput,
  WidgetVisitorCodeRequest,
  WidgetVisitorCodeSent,
  WidgetVisitorHistory,
} from "../../shared/types";
import { turnstileFrameUrl } from "../../shared/widget";

/**
 * The widget's own calls to the Worker's public widget API. Not the dashboard's
 * ApiClient: no cookie (the embed key, then a chat's session token), and errors
 * stay in the widget. A returning visitor's calls send the visitor's token instead
 * (visitor-memory.ts). widget.js points it at the helpdesk it was loaded from; the
 * dashboard's demo, which runs inside the helpdesk, at its own /api.
 */

const RECONNECT_MS = 3_000;

/** A call that failed. The message is the server's sentence, and the status its HTTP status; both null when the server couldn't be reached. */
export class WidgetApiError extends Error {
  constructor(
    readonly serverMessage: string | null,
    readonly status: number | null,
  ) {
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
  /** Sends one request; a failure throws WidgetApiError with the server's sentence and status. */
  async function send(method: Method, path: string, token: string | null, body?: unknown): Promise<Response> {
    const headers: Record<string, string> = { Accept: "application/json" };
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
    const init: RequestInit = { method, headers };
    // A file goes as multipart form data, which sets its own Content-Type.
    if (body instanceof FormData) {
      init.body = body;
    } else if (body !== undefined) {
      headers["Content-Type"] = "application/json";
      init.body = JSON.stringify(body);
    }
    let response: Response;
    try {
      response = await fetch(`${apiBase}${path}`, init);
    } catch {
      throw new WidgetApiError(null, null);
    }
    if (!response.ok) {
      const answer = (await response.json().catch(() => ({}))) as { message?: string };
      throw new WidgetApiError(answer.message ?? null, response.status);
    }
    return response;
  }

  async function call<Result>(method: Method, path: string, token: string | null, body?: unknown): Promise<Result> {
    const response = await send(method, path, token, body);
    if (response.status === 204) {
      return undefined as Result;
    }
    return (await response.json()) as Result;
  }

  function fileForm(file: File): FormData {
    const form = new FormData();
    form.append("file", file);
    return form;
  }

  function withKey(path: string, embedKey: string, extra: Record<string, string> = {}): string {
    const query = new URLSearchParams({ key: embedKey, ...extra });
    return `${path}?${query.toString()}`;
  }

  /** The spam check's frame for the page the widget is on (routes/turnstile-frame.ts), as a full address. */
  function frameUrl(embedKey: string): string {
    const apiUrl = new URL(apiBase, window.location.href).toString();
    return turnstileFrameUrl(apiUrl, embedKey, window.location.origin);
  }

  return {
    turnstileFrameUrl: frameUrl,
    config: (embedKey: string) => call<WidgetConfig>("GET", withKey("/widget/config", embedKey), null),
    listCollections: (embedKey: string) => call<WidgetCollection[]>("GET", withKey("/widget/collections", embedKey), null),
    suggestArticles: (embedKey: string, question: string) => call<WidgetArticleSummary[]>("GET", withKey("/widget/articles", embedKey, { q: question }), null),
    getArticle: (embedKey: string, articleId: Id) => call<WidgetArticle>("GET", withKey(`/widget/articles/${encodeURIComponent(articleId)}`, embedKey), null),
    sendMessage: (message: WidgetContactMessage) => call<WidgetContactSent>("POST", "/widget/conversations", null, message),
    askAi: (input: WidgetAiQuestion) => call<WidgetAiAnswer>("POST", "/widget/answers", null, input),

    startChat: (message: WidgetContactMessage) => call<WidgetChatSession>("POST", "/widget/chats", null, message),
    getChat: (token: string) => call<WidgetChat>("GET", "/widget/chat", token),
    sendChatMessage: (token: string, message: WidgetMessageInput) => call<WidgetChat>("POST", "/widget/chat/messages", token, message),
    uploadChatFile: (token: string, file: File) => call<WidgetAttachment>("POST", "/widget/chat/attachments", token, fileForm(file)),
    setTyping: (token: string, typing: boolean) => call<void>("POST", "/widget/chat/typing", token, { typing }),
    endChat: (token: string) => call<WidgetChat>("POST", "/widget/chat/end", token, {}),
    rateChat: (token: string, rating: WidgetChatRating) => call<WidgetChat>("POST", "/widget/chat/rating", token, rating),
    downloadChatAttachment: async (token: string, attachmentId: Id) => {
      const response = await send("GET", `/widget/chat/attachments/${encodeURIComponent(attachmentId)}`, token);
      return response.blob();
    },
    listenToChat: (token: string, onEvent: (event: WidgetChatEvent) => void, onReconnect: () => void, signal: AbortSignal) =>
      listenToChat(apiBase, token, onEvent, onReconnect, signal),

    requestVisitorCode: (input: WidgetVisitorCodeRequest) => call<WidgetVisitorCodeSent>("POST", "/widget/visitor/code", null, input),
    verifyVisitorCode: (visitorToken: string, code: string) => call<WidgetVisitorHistory>("POST", "/widget/visitor/verify", visitorToken, { code }),
    signOutVisitor: (visitorToken: string) => call<void>("POST", "/widget/visitor/sign-out", visitorToken, {}),
    listConversations: (visitorToken: string) => call<WidgetVisitorHistory>("GET", "/widget/visitor/conversations", visitorToken),
    getConversation: (visitorToken: string, conversationId: Id) =>
      call<WidgetConversation>("GET", `/widget/visitor/conversations/${encodeURIComponent(conversationId)}`, visitorToken),
    replyToConversation: (visitorToken: string, conversationId: Id, message: WidgetMessageInput) =>
      call<WidgetConversation>("POST", `/widget/visitor/conversations/${encodeURIComponent(conversationId)}/messages`, visitorToken, message),
    uploadConversationFile: (visitorToken: string, file: File) => call<WidgetAttachment>("POST", "/widget/visitor/attachments", visitorToken, fileForm(file)),
    downloadConversationAttachment: async (visitorToken: string, conversationId: Id, attachmentId: Id) => {
      const path = `/widget/visitor/conversations/${encodeURIComponent(conversationId)}/attachments/${encodeURIComponent(attachmentId)}`;
      const response = await send("GET", path, visitorToken);
      return response.blob();
    },
    resumeChat: (visitorToken: string, conversationId: Id) =>
      call<WidgetChatSession>("POST", `/widget/visitor/conversations/${encodeURIComponent(conversationId)}/chat`, visitorToken, {}),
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
