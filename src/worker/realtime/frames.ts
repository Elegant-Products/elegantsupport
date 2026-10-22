/**
 * The text the Durable Object sends down each WebSocket. It is already a
 * Server-Sent Events message, so the Worker writes it into the browser's
 * stream as it is (realtime/event-stream.ts).
 */

/** One SSE message. An id makes it replayable: the browser sends the last one back as Last-Event-ID when it reconnects. */
export function sseMessage(event: string, data: unknown, id?: number): string {
  let text = `event: ${event}\n`;
  if (id !== undefined) {
    text += `id: ${id}\n`;
  }
  text += `data: ${JSON.stringify(data)}\n\n`;
  return text;
}

/** The names of the SSE events, as the browser listens for them. */
export const SSE_EVENTS = {
  /** First message on every stream; its id is where replay starts next time. */
  ready: "ready",
  /** A LiveEvent for the dashboard. */
  live: "live",
  /** The whole presence list, without the agent who receives it. */
  presence: "presence",
  /** Something the website widget's open chat should know (WidgetChatEvent). */
  chat: "chat",
};

/** The Worker pings the Durable Object with this; the runtime answers without waking it. */
export const PING = "ping";
export const PONG = "pong";
