import type { Id, LiveEvent, PresenceActivity, TicketPresence } from "../../../shared/types";
import { requestJson } from "./request";

/**
 * The dashboard's one connection to the Worker's live stream (Server-Sent Events),
 * shared by the live events and the presence feed. It opens with the first
 * subscriber and closes with the last.
 *
 * Reconnecting: the browser's EventSource reconnects by itself and sends the last
 * event id, so the server replays what was missed (or sends "resync" when that's no
 * longer kept). If the server refuses the stream, EventSource gives up; then this
 * opens a new one a few seconds later, asking for events after the last one seen.
 * Each time the stream connects it reports this tab's presence again: the server only
 * keeps presence from connected dashboards, and forgets it when their last stream closes.
 */

const STREAM_PATH = "/api/live/events";
const REOPEN_MS = 5_000;

const liveListeners = new Set<(event: LiveEvent) => void>();
const presenceListeners = new Set<(presence: TicketPresence[]) => void>();

let source: EventSource | null = null;
let reopenTimer: number | null = null;
let lastEventId: string | null = null;
let latestPresence: TicketPresence[] = [];
/** What this tab last reported for each ticket it's on, to report again after a reconnect. */
const reportedPresence = new Map<Id, PresenceActivity>();

function streamUrl(): string {
  if (lastEventId === null) {
    return STREAM_PATH;
  }
  return `${STREAM_PATH}?after=${encodeURIComponent(lastEventId)}`;
}

/** The stream is (re)connected. The server only keeps presence from connected dashboards, so this tab reports its own again. */
function onReady(event: MessageEvent<string>): void {
  lastEventId = event.lastEventId;
  for (const [ticketId, activity] of reportedPresence) {
    // Best effort, like every presence report: a failed one waits for the next change.
    sendPresence(ticketId, activity).catch(() => undefined);
  }
}

function onLive(event: MessageEvent<string>): void {
  lastEventId = event.lastEventId;
  const liveEvent = JSON.parse(event.data) as LiveEvent;
  for (const listener of liveListeners) {
    listener(liveEvent);
  }
}

function onPresence(event: MessageEvent<string>): void {
  latestPresence = JSON.parse(event.data) as TicketPresence[];
  for (const listener of presenceListeners) {
    listener(latestPresence);
  }
}

/** EventSource retries a dropped stream by itself; a refused one is closed for good, so open a new one. */
function onError(): void {
  if (!source || source.readyState !== EventSource.CLOSED) {
    return;
  }
  source = null;
  reopenTimer = window.setTimeout(() => {
    reopenTimer = null;
    open();
  }, REOPEN_MS);
}

function open(): void {
  source = new EventSource(streamUrl());
  source.addEventListener("ready", onReady);
  source.addEventListener("live", onLive);
  source.addEventListener("presence", onPresence);
  source.addEventListener("error", onError);
}

function openIfNeeded(): void {
  if (!source && reopenTimer === null) {
    open();
  }
}

function closeIfUnused(): void {
  if (liveListeners.size > 0 || presenceListeners.size > 0) {
    return;
  }
  source?.close();
  source = null;
  if (reopenTimer !== null) {
    window.clearTimeout(reopenTimer);
    reopenTimer = null;
  }
  lastEventId = null;
  latestPresence = [];
}

export function subscribeToLiveEvents(listener: (event: LiveEvent) => void): () => void {
  liveListeners.add(listener);
  openIfNeeded();
  return () => {
    liveListeners.delete(listener);
    closeIfUnused();
  };
}

export function subscribeTicketPresence(listener: (presence: TicketPresence[]) => void): () => void {
  presenceListeners.add(listener);
  openIfNeeded();
  listener(latestPresence);
  return () => {
    presenceListeners.delete(listener);
    closeIfUnused();
  };
}

function sendPresence(ticketId: Id, activity: PresenceActivity | null): Promise<void> {
  return requestJson<void>("POST", "/live/presence", { ticketId, activity });
}

/** Tells teammates what this tab is doing on a ticket, and remembers it for after a reconnect. */
export function reportTicketPresence(ticketId: Id, activity: PresenceActivity | null): Promise<void> {
  if (activity === null) {
    reportedPresence.delete(ticketId);
  } else {
    reportedPresence.set(ticketId, activity);
  }
  return sendPresence(ticketId, activity);
}
