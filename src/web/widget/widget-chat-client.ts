import type { WidgetAiAnswer, WidgetAiQuestion, WidgetChat, WidgetChatEvent, WidgetChatRating, WidgetChatSession, WidgetChatStart } from "../../shared/types";

/**
 * The widget's own calls to the Worker's public widget API: live chat, and the AI
 * teammate's answer. Not the dashboard's
 * ApiClient: no cookie, a session token instead, and errors stay in the widget.
 * The demo runs inside the helpdesk, so the API is at /api; the production widget
 * bundle will point this at the helpdesk's address.
 */

const API_BASE = "/api";
const RECONNECT_MS = 3_000;

/** A call that failed. The message is the server's sentence, or null when the server couldn't be reached. */
export class WidgetChatError extends Error {
  constructor(readonly serverMessage: string | null) {
    super(serverMessage ?? "The chat server couldn't be reached.");
  }
}

async function call<Result>(method: "GET" | "POST", path: string, token: string | null, body?: unknown): Promise<Result> {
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
    response = await fetch(`${API_BASE}${path}`, init);
  } catch {
    throw new WidgetChatError(null);
  }
  if (!response.ok) {
    const answer = (await response.json().catch(() => ({}))) as { message?: string };
    throw new WidgetChatError(answer.message ?? null);
  }
  if (response.status === 204) {
    return undefined as Result;
  }
  return (await response.json()) as Result;
}

export const widgetChatApi = {
  start: (input: WidgetChatStart) => call<WidgetChatSession>("POST", "/widget/chats", null, input),
  get: (token: string) => call<WidgetChat>("GET", "/widget/chat", token),
  send: (token: string, body: string) => call<WidgetChat>("POST", "/widget/chat/messages", token, { body }),
  typing: (token: string, typing: boolean) => call<void>("POST", "/widget/chat/typing", token, { typing }),
  end: (token: string) => call<WidgetChat>("POST", "/widget/chat/end", token, {}),
  rate: (token: string, rating: WidgetChatRating) => call<WidgetChat>("POST", "/widget/chat/rating", token, rating),
};

/** The AI teammate's answer from the help centre, before the contact form. Needs no chat. */
export const widgetAnswerApi = {
  ask: (input: WidgetAiQuestion) => call<WidgetAiAnswer>("POST", "/widget/answers", null, input),
};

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
async function readStream(token: string, onEvent: (event: WidgetChatEvent) => void, signal: AbortSignal): Promise<boolean> {
  const response = await fetch(`${API_BASE}/widget/chat/events`, { headers: { Authorization: `Bearer ${token}` }, signal });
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
export async function listenToChat(token: string, onEvent: (event: WidgetChatEvent) => void, onReconnect: () => void, signal: AbortSignal): Promise<void> {
  let firstConnection = true;
  while (!signal.aborted) {
    if (!firstConnection) {
      onReconnect();
    }
    firstConnection = false;
    try {
      const keepListening = await readStream(token, onEvent, signal);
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
