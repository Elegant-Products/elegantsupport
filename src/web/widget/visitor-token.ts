import { readStored, removeStored, writeStored } from "./widget-storage";

/**
 * The returning visitor's token (worker/domain/widget-visitors.ts), kept in the browser on
 * the customer's site, one per widget. A browser that blocks storage just gets a fresh
 * visitor on each visit.
 */

function storageKey(embedKey: string): string {
  return `elegantsupport-visitor:${embedKey}`;
}

export function readVisitorToken(embedKey: string): string | null {
  return readStored(storageKey(embedKey));
}

/** Keeps the token the server sent back; null (a form dropped as spam) keeps what the browser has. */
export function keepVisitorToken(embedKey: string, token: string | null): void {
  if (token === null) {
    return;
  }
  writeStored(storageKey(embedKey), token);
}

export function forgetVisitorToken(embedKey: string): void {
  removeStored(storageKey(embedKey));
}
