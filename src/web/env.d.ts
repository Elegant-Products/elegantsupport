/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** "http" talks to the Worker's API; anything else (the default) uses the in-memory mock. */
  readonly VITE_API?: string;
  /** Where the mock looks up a personal demo link's token (mock/starting-identity.ts). Defaults to https://elegantsupport.ai/api/demo/. */
  readonly VITE_DEMO_LOOKUP_URL?: string;
}
