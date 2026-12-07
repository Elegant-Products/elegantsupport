/// <reference types="vite/client" />

/**
 * True under the dev server and in tests, false in the build that is deployed:
 * Vite builds the Worker and writes the value in at build time. Dev-only tools,
 * like the outbox page, check it. Read on each call, so a test can stand in for the
 * deployed build with vi.stubEnv("DEV", false).
 */
export function isDevelopment(): boolean {
  return import.meta.env.DEV;
}
