import { Hono } from "hono";
import { z } from "zod";
import { TURNSTILE_FRAME_PATH, TURNSTILE_MESSAGE_KIND } from "../../shared/widget";
import { randomToken } from "../auth/tokens";
import { getTurnstileFrame, type TurnstileFrame } from "../domain/widget-site";
import type { AppEnv } from "../env";
import { helpCentreTranslator } from "../help-centre/i18n";
import { RequestError } from "../lib/errors";
import { requestOrigin } from "../lib/app-url";
import { escapeHtml } from "../lib/html";
import { queryParams } from "../lib/validation";

/**
 * The spam check for widget.js and the help centre's Contact us. A Turnstile site key
 * only works on the hostnames it lists, and the widget runs on customers' own sites (and
 * a host may serve the help centre on a customer's own domain), so the challenge runs
 * here, on the helpdesk's own address, in a frame the form holds. The site key then
 * only needs this install's hostname.
 *
 * The frame names the page that holds it (?origin=), which must be the workspace's help
 * centre, one of the widget's allowed websites, or the install's own pages
 * (domain/widget-site.ts), and its frame-ancestors policy makes the browser refuse any
 * other page. It posts each token to that origin only; the page takes messages from
 * this frame's origin only.
 */
export const turnstileFrameRoutes = new Hono<AppEnv>();

const TURNSTILE_SCRIPT = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit&onload=onTurnstileLoad";

const frameSchema = z.object({
  key: z.string().min(1).max(100),
  origin: z.string().min(1).max(300),
  after: z
    .string()
    .regex(/^[\w-]{1,40}$/)
    .optional(),
});

/** The page's origin exactly as a browser writes it ("https://elegantproducts.ai"), since it goes into a header. */
function pageOrigin(value: string): string {
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    throw new RequestError(400, "The spam check needs the page's origin.");
  }
  if (parsed.origin !== value) {
    throw new RequestError(400, "The spam check needs the page's origin.");
  }
  return value;
}

/** A value for the inline script, safe inside <script>. */
function scriptValue(value: unknown): string {
  return JSON.stringify(value).replaceAll("<", "\\u003c");
}

/**
 * Renders Turnstile and posts every token (null when it expires or fails) to the page that
 * holds the frame. Turnstile draws something only when the visitor has to do something
 * ("interaction-only"); the page hears when, so it keeps no empty space for the frame.
 * A browser Turnstile doesn't support, or one that blocks its script, counts as failed too.
 */
function frameScript(frame: TurnstileFrame, parentOrigin: string): string {
  return `
function tell(token, visible, errorCode) {
  window.parent.postMessage({ kind: ${scriptValue(TURNSTILE_MESSAGE_KIND)}, token: token, visible: visible, errorCode: errorCode }, ${scriptValue(parentOrigin)});
}
window.addEventListener("error", function (event) {
  if (event.target instanceof HTMLScriptElement) { tell(null, false, "script-blocked"); }
}, true);
window.onTurnstileLoad = function () {
  turnstile.render("#check", {
    sitekey: ${scriptValue(frame.siteKey)},
    theme: "light",
    size: "flexible",
    appearance: "interaction-only",
    callback: function (token) { tell(token, false, null); },
    "expired-callback": function () { tell(null, false, null); },
    "before-interactive-callback": function () { tell(null, true, null); },
    "unsupported-callback": function () { tell(null, true, "unsupported-browser"); },
    "error-callback": function (errorCode) { tell(null, true, String(errorCode)); }
  });
};`;
}

function framePage(frame: TurnstileFrame, parentOrigin: string, nonce: string): string {
  const title = helpCentreTranslator(frame.language)("widget:check.frameTitle");
  return `<!doctype html>
<html lang="${escapeHtml(frame.language)}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>${escapeHtml(title)}</title>
<style>html, body { margin: 0; overflow: hidden; background: transparent; }</style>
<script nonce="${nonce}">${frameScript(frame, parentOrigin)}</script>
<script nonce="${nonce}" src="${TURNSTILE_SCRIPT}" async defer></script>
</head>
<body><div id="check"></div></body>
</html>`;
}

/** The pages that may hold the frame: the one it names and the install's own, each once. */
function frameAncestors(parentOrigin: string, appOrigin: string): string {
  if (parentOrigin === appOrigin) {
    return appOrigin;
  }
  return `${parentOrigin} ${appOrigin}`;
}

/** Only Turnstile's own script and frame, and only inside the page it names (or the helpdesk's own pages). */
function contentSecurityPolicy(nonce: string, parentOrigin: string, appOrigin: string): string {
  return [
    "default-src 'none'",
    `script-src 'nonce-${nonce}' https://challenges.cloudflare.com`,
    "frame-src https://challenges.cloudflare.com",
    "style-src 'unsafe-inline'",
    "base-uri 'none'",
    `frame-ancestors ${frameAncestors(parentOrigin, appOrigin)}`,
  ].join("; ");
}

turnstileFrameRoutes.get(TURNSTILE_FRAME_PATH, queryParams(frameSchema), async (context) => {
  const { key, origin, after } = context.req.valid("query");
  const parentOrigin = pageOrigin(origin);
  const appOrigin = requestOrigin(context);
  const caller = { embedKey: key, origin: parentOrigin, appOrigin, ip: context.req.header("CF-Connecting-IP") };
  const frame = await getTurnstileFrame(context.env, context.var.db, caller, new Date());
  if (after !== undefined) {
    console.warn("Turnstile failed in the browser", { errorCode: after, embedKey: key, userAgent: context.req.header("User-Agent") });
  }
  const nonce = randomToken();
  context.header("Content-Security-Policy", contentSecurityPolicy(nonce, parentOrigin, appOrigin));
  context.header("Cache-Control", "no-store");
  return context.html(framePage(frame, parentOrigin, nonce));
});
