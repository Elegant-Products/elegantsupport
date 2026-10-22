import { callApi } from "./world";

/**
 * Reads a Server-Sent Events response the way a browser's EventSource would, for the
 * realtime tests: one parsed message at a time, failing instead of hanging when the
 * expected message doesn't come.
 */

export interface StreamMessage {
  event: string;
  id: string | null;
  data: unknown;
}

const WAIT_MS = 2_000;

export class EventStreamReader {
  private buffer = "";
  private readonly decoder = new TextDecoder();

  constructor(private readonly reader: ReadableStreamDefaultReader<Uint8Array>) {}

  /** The next message called `event`, skipping any others. */
  async next(event: string): Promise<StreamMessage> {
    for (;;) {
      const message = await this.nextMessage();
      if (message.event === event) {
        return message;
      }
    }
  }

  /** Whether a message called `event` arrives within a short wait. */
  async receives(event: string, waitMs = 300): Promise<boolean> {
    try {
      await this.withTimeout(this.next(event), waitMs);
      return true;
    } catch {
      return false;
    }
  }

  async close(): Promise<void> {
    await this.reader.cancel();
  }

  private async nextMessage(): Promise<StreamMessage> {
    for (;;) {
      const message = this.takeMessage();
      if (message) {
        return message;
      }
      const chunk = await this.withTimeout(this.reader.read(), WAIT_MS);
      if (chunk.done) {
        throw new Error("The stream ended.");
      }
      this.buffer += this.decoder.decode(chunk.value, { stream: true });
    }
  }

  /** One complete message from the buffer, or null. Comments and retry lines are skipped. */
  private takeMessage(): StreamMessage | null {
    for (;;) {
      const end = this.buffer.indexOf("\n\n");
      if (end === -1) {
        return null;
      }
      const block = this.buffer.slice(0, end);
      this.buffer = this.buffer.slice(end + 2);
      const message = parseBlock(block);
      if (message) {
        return message;
      }
    }
  }

  private withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`Nothing arrived within ${ms} ms.`)), ms);
      promise.then(
        (value) => {
          clearTimeout(timer);
          resolve(value);
        },
        (error: unknown) => {
          clearTimeout(timer);
          reject(error);
        },
      );
    });
  }
}

function parseBlock(block: string): StreamMessage | null {
  let event = "message";
  let id: string | null = null;
  let data: string | null = null;
  for (const line of block.split("\n")) {
    if (line.startsWith("event: ")) {
      event = line.slice("event: ".length);
    } else if (line.startsWith("id: ")) {
      id = line.slice("id: ".length);
    } else if (line.startsWith("data: ")) {
      data = line.slice("data: ".length);
    }
  }
  if (data === null) {
    return null;
  }
  return { event, id, data: JSON.parse(data) };
}

/** Opens the dashboard's live stream as the agent the cookie belongs to. */
export async function openLiveStream(cookie: string, lastEventId?: string): Promise<EventStreamReader> {
  const headers: Record<string, string> = { Cookie: cookie, Accept: "text/event-stream" };
  if (lastEventId !== undefined) {
    headers["Last-Event-ID"] = lastEventId;
  }
  const response = await callApi("/live/events", { headers });
  if (response.status !== 200 || !response.body) {
    throw new Error(`The live stream answered ${response.status}.`);
  }
  return new EventStreamReader(response.body.getReader());
}
