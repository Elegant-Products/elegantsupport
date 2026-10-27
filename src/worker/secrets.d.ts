/**
 * The Worker's secrets, declared here by hand and nowhere else. wrangler.jsonc has no
 * "secrets" list, and `npm run cf:typegen` reads no .dev.vars, so worker-configuration.d.ts
 * never has them and stays the same whatever a developer keeps in .dev.vars.
 * How to set each one: .dev.vars.example and src/worker/README.md, "Secrets".
 */
interface ElegantSupportSecrets {
  /** Required. Encrypts the secrets D1 keeps, like the AI teammate's provider key (lib/secret-box.ts). Without it, saving or using such a key fails, and the log says why. */
  SETTINGS_ENCRYPTION_KEY: string;
  /** Postmark's server token. Without it, mail goes to the outbox table instead of being sent. */
  POSTMARK_SERVER_TOKEN: string | undefined;
  /** The password Postmark's bounce and spam complaint webhook sends (routes/postmark-events.ts). Without it, that endpoint is off. */
  POSTMARK_WEBHOOK_PASSWORD: string | undefined;
  /** Postmark's account token, for the support addresses' domain authentication (DKIM, Return-Path). */
  POSTMARK_ACCOUNT_TOKEN: string | undefined;
  /** Cloudflare Turnstile's secret key, with the var TURNSTILE_SITE_KEY. Without both, Turnstile is off. */
  TURNSTILE_SECRET_KEY: string | undefined;
}

interface Env extends ElegantSupportSecrets {}

declare namespace Cloudflare {
  interface Env extends ElegantSupportSecrets {}
}
