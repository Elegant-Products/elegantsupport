import type { Context } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";

/**
 * The session cookie: httpOnly so page scripts can't read it, Secure, SameSite=Lax,
 * and with the __Host- prefix, so it is only ever sent to this exact host. Browsers
 * treat http://localhost as secure, so the same cookie works in local development.
 *
 * Cross-site requests are also refused by Hono's csrf middleware (index.ts).
 */

const COOKIE_NAME = "es_session";

export function readSessionToken(context: Context): string | null {
  return getCookie(context, COOKIE_NAME, "host") ?? null;
}

export function setSessionCookie(context: Context, token: string, expiresAt: Date): void {
  setCookie(context, COOKIE_NAME, token, {
    prefix: "host",
    path: "/",
    httpOnly: true,
    secure: true,
    sameSite: "Lax",
    expires: expiresAt,
  });
}

export function clearSessionCookie(context: Context): void {
  deleteCookie(context, COOKIE_NAME, { prefix: "host", path: "/", secure: true });
}
