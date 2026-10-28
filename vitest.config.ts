import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

// The Worker's tests run inside the Workers runtime against a local D1, with the
// migrations in migrations/ applied first (tests/support/apply-migrations.ts).
export default defineConfig(async () => {
  const migrations = await readD1Migrations("migrations");
  return {
    plugins: [
      cloudflareTest({
        wrangler: { configPath: "./wrangler.jsonc" },
        miniflare: {
          bindings: {
            TEST_MIGRATIONS: migrations,
            // A fixed test key for lib/secret-box.ts; production sets its own secret.
            SETTINGS_ENCRYPTION_KEY: "dGVzdC1vbmx5LWtleS1lbGVnYW50c3VwcG9ydC0zMmI=",
            // The vars the tests expect, pinned so a developer's .dev.vars can't change them.
            INBOUND_EMAIL_DOMAIN: "inbound.example.com",
            // The address tests call (tests/support/world.ts), which the MCP sign-in issues tokens for.
            APP_URL: "https://helpdesk.example.com",
            // Turnstile is off unless a test turns it on (tests/support/turnstile-world.ts).
            TURNSTILE_SITE_KEY: "",
            // The public demo's "save nothing" switch, off (one test turns it on).
            DEMO_NOTHING_SAVED: "",
            TURNSTILE_SECRET_KEY: "",
            // The optional secrets, off, so tests never use a developer's own from .dev.vars
            // (a test that needs one sets it itself).
            POSTMARK_SERVER_TOKEN: "",
            POSTMARK_ACCOUNT_TOKEN: "",
            POSTMARK_WEBHOOK_PASSWORD: "",
          },
        },
      }),
    ],
    test: {
      include: ["tests/**/*.test.ts"],
      setupFiles: ["./tests/support/apply-migrations.ts"],
    },
  };
});
