import type { StoredWidgetSettings } from "../../shared/types";

/**
 * Cloudflare Turnstile on the public forms: the widget's contact form, starting a widget
 * chat, and the help centre's Contact us. It is on when the install sets both keys
 * (the var TURNSTILE_SITE_KEY and the secret TURNSTILE_SECRET_KEY) and the workspace's
 * widget has spam protection on. A form's token is checked with Siteverify:
 * https://developers.cloudflare.com/turnstile/get-started/server-side-validation/
 */

const SITEVERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";
/** Siteverify refuses longer tokens, so they aren't sent. */
const MAX_TOKEN_LENGTH = 2048;
/** Cloudflare's own examples wait 10 seconds. */
const SITEVERIFY_TIMEOUT_MS = 10_000;

/** The install's site key when it has both keys, or null: then Turnstile is off everywhere. */
export function installTurnstileKey(env: Env): string | null {
  // wrangler.jsonc's empty default types it as "", whatever the install sets.
  const siteKey: string = env.TURNSTILE_SITE_KEY;
  if (siteKey === "" || !env.TURNSTILE_SECRET_KEY) {
    return null;
  }
  return siteKey;
}

/**
 * The site key a workspace's public forms show Turnstile with. Null, and nothing is
 * checked, unless the install has both keys and the widget's spam protection is on.
 */
export function formsTurnstileKey(env: Env, settings: StoredWidgetSettings): string | null {
  if (!settings.spamProtection) {
    return null;
  }
  return installTurnstileKey(env);
}

interface SiteverifyAnswer {
  success: boolean;
  "error-codes"?: string[];
}

async function askSiteverify(secret: string, token: string, ip: string | undefined): Promise<SiteverifyAnswer> {
  const body = new URLSearchParams({ secret, response: token });
  if (ip) {
    body.set("remoteip", ip);
  }
  const response = await fetch(SITEVERIFY_URL, { method: "POST", body, signal: AbortSignal.timeout(SITEVERIFY_TIMEOUT_MS) });
  if (!response.ok) {
    throw new Error(`Siteverify answered ${response.status}`);
  }
  return (await response.json()) as SiteverifyAnswer;
}

/**
 * Whether Siteverify accepts the token from a form. No token, a refused or spent one,
 * and no answer within 10 seconds are all a no: while Cloudflare can't be reached the
 * form asks the person to try again rather than letting everything through.
 */
export async function verifyTurnstile(env: Env, token: string | null, ip: string | undefined): Promise<boolean> {
  const secret = env.TURNSTILE_SECRET_KEY;
  if (!secret || !token || token.length > MAX_TOKEN_LENGTH) {
    return false;
  }
  try {
    const answer = await askSiteverify(secret, token, ip);
    if (!answer.success) {
      console.warn("Turnstile refused a token", answer["error-codes"]);
    }
    return answer.success === true;
  } catch (error) {
    console.warn("Turnstile's Siteverify didn't answer", error);
    return false;
  }
}
