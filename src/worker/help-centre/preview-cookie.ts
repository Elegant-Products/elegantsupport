import type { Context } from "hono";
import { getCookie, setCookie } from "hono/cookie";

/**
 * Keeps a preview going from page to page on the host that serves the help centre. A
 * preview link (domain/help-centre-preview.ts) is opened once: its token goes into this
 * cookie, which lasts as long as the token, and the address drops it. So the pages'
 * links, forms and canonical address are the same as readers', with no token to copy
 * or leak. httpOnly, Secure and __Host-, like the session cookie; browsers treat
 * http://localhost as secure, so it works in local development too.
 */

const COOKIE_NAME = "es_preview";

export function readPreviewToken(context: Context): string | null {
  return getCookie(context, COOKIE_NAME, "host") ?? null;
}

export function setPreviewCookie(context: Context, token: string, expiresAt: Date): void {
  setCookie(context, COOKIE_NAME, token, {
    prefix: "host",
    path: "/",
    httpOnly: true,
    secure: true,
    sameSite: "Lax",
    expires: expiresAt,
  });
}
