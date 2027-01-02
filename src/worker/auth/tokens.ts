import type { Context } from "hono";

/** Random tokens and their hashes, for sessions and every emailed link. WebCrypto only. */

export function bytesToHex(bytes: Uint8Array): string {
  let hex = "";
  for (const byte of bytes) {
    hex += byte.toString(16).padStart(2, "0");
  }
  return hex;
}

/** 32 random bytes as 64 hex characters. */
export function randomToken(): string {
  return bytesToHex(crypto.getRandomValues(new Uint8Array(32)));
}

/** An emailed code people type: six digits, from the platform's secure random numbers. Short enough to guess, so count wrong tries. */
export function sixDigitCode(): string {
  const [random] = crypto.getRandomValues(new Uint32Array(1));
  return String(random % 1_000_000).padStart(6, "0");
}

/**
 * What the database keeps instead of a token. The tokens are 256 random bits, so a
 * plain SHA-256 can't be reversed or guessed; no secret pepper is needed, which keeps
 * a self-hosted install free of one more secret to set.
 */
/**
 * The token in an `Authorization: Bearer …` header, or null when the request has none.
 * One reader for every caller: API keys, widget chat sessions and widget visitors.
 */
export function readBearerToken(context: Context): string | null {
  const header = context.req.header("Authorization");
  if (!header) {
    return null;
  }
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  if (!match) {
    return null;
  }
  return match[1].trim();
}

export async function hashToken(token: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return bytesToHex(new Uint8Array(digest));
}
