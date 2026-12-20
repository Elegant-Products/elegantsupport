/**
 * The returning visitor's token (worker/domain/widget-visitors.ts), kept in the
 * browser's local storage on the customer's site, one per widget. A browser that
 * blocks storage just gets a fresh visitor on each visit.
 */

function storageKey(embedKey: string): string {
  return `elegantsupport-visitor:${embedKey}`;
}

export function readVisitorToken(embedKey: string): string | null {
  try {
    return window.localStorage.getItem(storageKey(embedKey));
  } catch {
    return null;
  }
}

/** Keeps the token the server sent back; null (a form dropped as spam) keeps what the browser has. */
export function keepVisitorToken(embedKey: string, token: string | null): void {
  if (token === null) {
    return;
  }
  try {
    window.localStorage.setItem(storageKey(embedKey), token);
  } catch {
    // Storage is blocked: the visitor is remembered for this page only.
  }
}

export function forgetVisitorToken(embedKey: string): void {
  try {
    window.localStorage.removeItem(storageKey(embedKey));
  } catch {
    // Nothing was kept.
  }
}
