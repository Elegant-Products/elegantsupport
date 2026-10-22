import type { Context } from "hono";

/**
 * Where the dashboard is, like "https://help.example.com", for the links in account
 * emails. The dashboard and the API share an origin, so the request's own origin is it.
 */
export function appUrlOf(context: Context): string {
  return new URL(context.req.url).origin;
}

/** The caller's IP address, for the sign-in limit. Cloudflare sets the header; local tests may not. */
export function ipAddressOf(context: Context): string | null {
  return context.req.header("CF-Connecting-IP") ?? null;
}
