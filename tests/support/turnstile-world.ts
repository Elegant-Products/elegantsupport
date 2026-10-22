import { env } from "cloudflare:workers";
import { vi } from "vitest";

/**
 * Cloudflare Turnstile for the tests: its keys switched on and off, and Siteverify
 * stubbed, so no test ever calls Cloudflare. The keys are Cloudflare's documented
 * always-pass test keys; what Siteverify answers is up to each test.
 */

export const SITE_KEY = "1x00000000000000000000AA";
const SECRET_KEY = "1x0000000000000000000000000000000AA";
/** The token Cloudflare's test site keys hand out. */
export const TOKEN = "XXXX.DUMMY.TOKEN.XXXX";

const SITEVERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

/** The install's keys, as wrangler.jsonc's var and the secret would set them. */
export function turnTurnstileOn(): void {
  Object.assign(env, { TURNSTILE_SITE_KEY: SITE_KEY, TURNSTILE_SECRET_KEY: SECRET_KEY });
}

/** wrangler.jsonc's empty site key, and no secret: Turnstile is off. */
export function turnTurnstileOff(): void {
  Object.assign(env, { TURNSTILE_SITE_KEY: "", TURNSTILE_SECRET_KEY: undefined });
}

export interface SiteverifyCall {
  secret: string | null;
  response: string | null;
  remoteip: string | null;
  /** Whether the call could be given up on (the 10-second timeout). */
  hasTimeout: boolean;
}

type SiteverifyAnswer = "pass" | "fail" | "timeout";

function textOf(form: FormData, field: string): string | null {
  const value = form.get(field);
  if (typeof value === "string") {
    return value;
  }
  return null;
}

/** Siteverify answers every call the same way; other requests go out as usual. Returns the calls it saw. */
export function stubSiteverify(answer: SiteverifyAnswer): SiteverifyCall[] {
  const calls: SiteverifyCall[] = [];
  const realFetch = globalThis.fetch;
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const request = new Request(input, init);
    if (request.url !== SITEVERIFY_URL) {
      return realFetch(input, init);
    }
    const form = await request.formData();
    calls.push({
      secret: textOf(form, "secret"),
      response: textOf(form, "response"),
      remoteip: textOf(form, "remoteip"),
      hasTimeout: init?.signal instanceof AbortSignal,
    });
    if (answer === "timeout") {
      throw new DOMException("The operation was aborted due to timeout", "TimeoutError");
    }
    if (answer === "fail") {
      return Response.json({ success: false, "error-codes": ["invalid-input-response"] });
    }
    return Response.json({ success: true, challenge_ts: new Date().toISOString(), hostname: "helpdesk.example.com", "error-codes": [] });
  });
  return calls;
}
