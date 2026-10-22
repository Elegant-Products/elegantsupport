declare namespace Cloudflare {
  interface Env {
    /** The SQL in migrations/, read by vitest.config.ts. */
    TEST_MIGRATIONS: import("cloudflare:test").D1Migration[];
  }
}
