import type { Context } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import type { AppEnv } from "../env";

/**
 * The session cookie: httpOnly so page scripts can't read it, Secure, SameSite=Lax,
 * and with the __Host- prefix, so it is only ever sent to this exact host. Browsers
 * treat http://localhost as secure, so the same cookie works in local development.
 *
 * Cross-site requests are also refused by Hono's csrf middleware (index.ts).
 *
 * With the var SIGNED_IN_HINT_DOMAIN set (like "elegantsupport.ai"), each sign-in also sets
 * a second cookie, es_signed_in=1, on that domain and its subdomains, and sign-out clears it.
 * It holds no token and proves nothing: it only lets a website on that domain show
 * "Dashboard" instead of "Log in". Page scripts can read it, so it is not httpOnly.
 * It ends when the session does, so a session that ends any other way leaves no stale hint.
 */

const COOKIE_NAME = "es_session";
const SIGNED_IN_HINT_COOKIE_NAME = "es_signed_in";

export function readSessionToken(context: Context): string | null {
  return getCookie(context, COOKIE_NAME, "host") ?? null;
}

export function setSessionCookie(context: Context<AppEnv>, token: string, expiresAt: Date): void {
  setCookie(context, COOKIE_NAME, token, {
    prefix: "host",
    path: "/",
    httpOnly: true,
    secure: true,
    sameSite: "Lax",
    expires: expiresAt,
  });
  setSignedInHintCookie(context, expiresAt);
}

export function clearSessionCookie(context: Context<AppEnv>): void {
  deleteCookie(context, COOKIE_NAME, { prefix: "host", path: "/", secure: true });
  clearSignedInHintCookie(context);
}

function setSignedInHintCookie(context: Context<AppEnv>, expiresAt: Date): void {
  const domain = context.env.SIGNED_IN_HINT_DOMAIN;
  if (!domain) {
    return;
  }
  setCookie(context, SIGNED_IN_HINT_COOKIE_NAME, "1", {
    domain,
    path: "/",
    secure: true,
    sameSite: "Lax",
    expires: expiresAt,
  });
}

function clearSignedInHintCookie(context: Context<AppEnv>): void {
  const domain = context.env.SIGNED_IN_HINT_DOMAIN;
  if (!domain) {
    return;
  }
  deleteCookie(context, SIGNED_IN_HINT_COOKIE_NAME, { domain, path: "/", secure: true });
}
