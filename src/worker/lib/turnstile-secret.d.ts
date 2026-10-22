/**
 * Cloudflare Turnstile's secret key. It's optional (Turnstile stays off without it), so
 * wrangler types can't see it; it's declared here instead. The site key is the var
 * TURNSTILE_SITE_KEY in wrangler.jsonc. How to set both: src/worker/README.md, "Cloudflare Turnstile".
 */
interface TurnstileSecret {
  TURNSTILE_SECRET_KEY?: string;
}

interface Env extends TurnstileSecret {}

declare namespace Cloudflare {
  interface Env extends TurnstileSecret {}
}
