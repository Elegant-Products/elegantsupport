import { readStored, removeStored, writeStored } from "./widget-storage";

/**
 * The returning visitor, kept in the browser on the customer's site, one per widget: their
 * token (worker/domain/widget-visitors.ts), and the name and email they last typed, so no
 * form asks for them twice. The email proves nothing: only a code sent to it opens its conversations.
 * A browser that blocks storage just gets a fresh visitor on each visit.
 */

function tokenKey(embedKey: string): string {
  return `elegantsupport-visitor:${embedKey}`;
}

function emailKey(embedKey: string): string {
  return `elegantsupport-visitor-email:${embedKey}`;
}

function nameKey(embedKey: string): string {
  return `elegantsupport-visitor-name:${embedKey}`;
}

export function readVisitorToken(embedKey: string): string | null {
  return readStored(tokenKey(embedKey));
}

/** Keeps the token the server sent back; null (a form dropped as spam) keeps what the browser has. */
export function keepVisitorToken(embedKey: string, token: string | null): void {
  if (token === null) {
    return;
  }
  writeStored(tokenKey(embedKey), token);
}

/** The email the visitor last typed in this widget; empty when they haven't. */
export function readVisitorEmail(embedKey: string): string {
  return readStored(emailKey(embedKey)) ?? "";
}

export function keepVisitorEmail(embedKey: string, email: string): void {
  writeStored(emailKey(embedKey), email);
}

/** The name the visitor last typed in this widget; empty when they haven't. */
export function readVisitorName(embedKey: string): string {
  return readStored(nameKey(embedKey)) ?? "";
}

interface VisitorDetails {
  token: string | null;
  name: string;
  email: string;
}

/** Who sent the form. A form without a name keeps the one given before. */
export function keepVisitorDetails(embedKey: string, { token, name, email }: VisitorDetails): void {
  keepVisitorToken(embedKey, token);
  keepVisitorEmail(embedKey, email);
  if (name !== "") {
    writeStored(nameKey(embedKey), name);
  }
}

/** Signed out, or no longer known to the server: the next person on this browser starts afresh. */
export function forgetVisitor(embedKey: string): void {
  removeStored(tokenKey(embedKey));
  removeStored(emailKey(embedKey));
  removeStored(nameKey(embedKey));
}
