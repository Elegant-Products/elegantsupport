import type { Context } from "hono";
import { installAddress } from "../db/schema";
import type { Db, Statement } from "../db/client";
import { RequestError } from "./errors";
import { isoTime } from "./time";

/**
 * The install's public address, like "https://help.example.com". Every link that leaves
 * the install (in an email, or shown to customers) starts here, never at the request's own
 * host, which can be any hostname that reaches the Worker (a workers.dev address, a help
 * centre's custom domain).
 *
 * It is APP_URL from wrangler.jsonc when that is set. A self-hosted install deployed as it
 * comes leaves APP_URL empty, and uses the address its first-run setup was opened on:
 * domain/install.ts saves it once, with the workspace, and no later request changes it.
 * The Worker's handlers load the saved one (loadSavedAppOrigin) before they do anything,
 * so appOrigin itself stays a plain lookup.
 */

const NO_ADDRESS_YET = "This install has no address yet. Finish its first-run setup at /setup, or set APP_URL in wrangler.jsonc.";

/** The saved address, once this isolate has read it. It never changes after it's saved. */
let savedOrigin: string | null = null;

/** APP_URL from wrangler.jsonc, or "" when it's left empty. */
function configuredAppUrl(env: Env): string {
  const configured: string = env.APP_URL;
  return configured;
}

/**
 * The address this request reached the Worker on, like "https://app.elegantsupport.ai".
 * Unlike appOrigin, it's whichever host was called: the widget lets its own pages through
 * by it, and first-run setup saves it.
 */
export function requestOrigin(context: Context): string {
  return new URL(context.req.url).origin;
}

export function appOrigin(env: Env): string {
  const configured = configuredAppUrl(env);
  if (configured !== "") {
    return new URL(configured).origin;
  }
  if (savedOrigin !== null) {
    return savedOrigin;
  }
  throw new RequestError(503, NO_ADDRESS_YET);
}

/** Reads the address first-run setup saved, when APP_URL is empty and this isolate hasn't read it yet. */
export async function loadSavedAppOrigin(env: Env, db: Db): Promise<void> {
  if (configuredAppUrl(env) !== "" || savedOrigin !== null) {
    return;
  }
  const saved = await db.select({ origin: installAddress.origin }).from(installAddress).get();
  if (saved) {
    savedOrigin = saved.origin;
  }
}

/** First-run setup's statement that saves the address it was opened on. Only the first one is kept. */
export function saveAppOriginStatement(db: Db, origin: string, now: Date): Statement {
  return db
    .insert(installAddress)
    .values({ id: 1, origin, savedAt: isoTime(now) })
    .onConflictDoNothing();
}

/** The caller's IP address, for the sign-in limit. Cloudflare sets the header; local tests may not. */
export function ipAddressOf(context: Context): string | null {
  return context.req.header("CF-Connecting-IP") ?? null;
}
