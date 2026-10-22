/**
 * The email secrets. Both are optional, so wrangler types can't see them; they're
 * declared here instead. How to set them: .dev.vars.example and src/worker/README.md.
 */
interface EmailSecrets {
  /** Postmark's server token. Without it, mail goes to the outbox table instead of being sent. */
  POSTMARK_SERVER_TOKEN?: string;
  /** Postmark's account token, for the support addresses' domain authentication (DKIM, Return-Path). */
  POSTMARK_ACCOUNT_TOKEN?: string;
}

interface Env extends EmailSecrets {}

declare namespace Cloudflare {
  interface Env extends EmailSecrets {}
}
