import { useEffect, useSyncExternalStore } from "react";
import type { Id, PresenceActivity, TicketPresence } from "../../shared/types";
import { api } from "./index";

/**
 * Who else is on which ticket, for the ticket header, the composer and the
 * ticket list. One subscription to the feed serves every component on screen:
 * it opens with the first one and closes with the last.
 */

let current: TicketPresence[] = [];
const listeners = new Set<() => void>();
let closeFeed: (() => void) | null = null;

function notify(): void {
  for (const listener of listeners) {
    listener();
  }
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  if (!closeFeed) {
    closeFeed = api.subscribeTicketPresence((presence) => {
      current = presence;
      notify();
    });
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0 && closeFeed) {
      closeFeed();
      closeFeed = null;
      current = [];
    }
  };
}

function readCurrent(): TicketPresence[] {
  return current;
}

/** Every teammate on every ticket right now. */
export function usePresence(): TicketPresence[] {
  return useSyncExternalStore(subscribe, readCurrent);
}

/** The teammates on one ticket, in the order they arrived. */
export function presenceOn(presence: TicketPresence[], ticketId: Id): TicketPresence[] {
  const onTicket: TicketPresence[] = [];
  for (const entry of presence) {
    if (entry.ticketId === ticketId) {
      onTicket.push(entry);
    }
  }
  return onTicket;
}

/** The teammates writing a reply on the ticket right now. */
export function replyingOn(presence: TicketPresence[], ticketId: Id): TicketPresence[] {
  const replying: TicketPresence[] = [];
  for (const entry of presenceOn(presence, ticketId)) {
    if (entry.activity === "replying") {
      replying.push(entry);
    }
  }
  return replying;
}

/**
 * Tells teammates what the signed-in agent is doing on the ticket while the
 * calling component is on screen, and that they left when it goes. Presence
 * is best-effort: a failed report is dropped and the next change sends again.
 */
export function useReportTicketPresence(ticketId: Id, activity: PresenceActivity): void {
  useEffect(() => {
    api.reportTicketPresence(ticketId, activity).catch(() => undefined);
  }, [ticketId, activity]);

  useEffect(() => {
    return () => {
      api.reportTicketPresence(ticketId, null).catch(() => undefined);
    };
  }, [ticketId]);
}
