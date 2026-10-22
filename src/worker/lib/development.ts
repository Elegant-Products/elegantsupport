/// <reference types="vite/client" />

/**
 * True under the dev server and in tests, false in the build that is deployed:
 * Vite builds the Worker and writes the value in at build time. Dev-only tools,
 * like the outbox page, check it.
 */
export const isDevelopment: boolean = import.meta.env.DEV;
