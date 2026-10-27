import type { Context } from "hono";

/**
 * The dashboard's public address, like "https://help.example.com": APP_URL's origin.
 * Every link that leaves the install (in an email, or shown to customers) starts here,
 * never at the request's own host, which can be any hostname that reaches the Worker
 * (a workers.dev address, a help centre's custom domain).
 */
export function appOrigin(env: Env): string {
  return new URL(env.APP_URL).origin;
}

/** The caller's IP address, for the sign-in limit. Cloudflare sets the header; local tests may not. */
export function ipAddressOf(context: Context): string | null {
  return context.req.header("CF-Connecting-IP") ?? null;
}
