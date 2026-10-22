import { PING, PONG } from "./frames";

/**
 * Relays a Durable Object's WebSocket to the browser as Server-Sent Events.
 *
 * The object sends finished SSE text, so each message is written as it is. Every 25
 * seconds the stream gets an SSE comment, so proxies (Cloudflare's own idle-stream
 * timeout among them) keep it open, and the socket gets a ping, which the object's
 * auto-response answers without waking it. When the browser goes, the socket closes;
 * when the object closes the socket, the stream ends and the browser reconnects.
 */

const KEEP_ALIVE_MS = 25_000;
/** How long the browser waits before reconnecting after the stream drops. */
const RETRY_MS = 3_000;

const encoder = new TextEncoder();

/** `onLeave` runs when the browser closes the stream. */
export async function relayAsEventStream(stub: DurableObjectStub, connectUrl: string, onLeave?: () => void): Promise<Response> {
  const upstream = await stub.fetch(connectUrl, { headers: { Upgrade: "websocket" } });
  const socket = upstream.webSocket;
  if (!socket) {
    throw new Error(`The realtime object refused the stream (${upstream.status}).`);
  }
  socket.accept();

  let keepAlive: number | null = null;
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(encoder.encode(`retry: ${RETRY_MS}\n\n`));
      socket.addEventListener("message", (event) => {
        const text = String(event.data);
        // The answer to our own keep-alive ping, not something for the browser.
        if (text !== PONG) {
          controller.enqueue(encoder.encode(text));
        }
      });
      socket.addEventListener("close", () => {
        clearInterval(keepAlive);
        closeQuietly(controller);
      });
      keepAlive = setInterval(() => {
        controller.enqueue(encoder.encode(": keep-alive\n\n"));
        socket.send(PING);
      }, KEEP_ALIVE_MS);
    },
    cancel() {
      clearInterval(keepAlive);
      socket.close(1000, "The browser closed the stream.");
      onLeave?.();
    },
  });

  return new Response(body, {
    headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-store", "X-Accel-Buffering": "no" },
  });
}

/** The browser may already have gone, which closes the stream first. */
function closeQuietly(controller: ReadableStreamDefaultController<Uint8Array>): void {
  try {
    controller.close();
  } catch {
    // Already closed.
  }
}
