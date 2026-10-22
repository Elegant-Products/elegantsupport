/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** "http" talks to the Worker's API; anything else (the default) uses the in-memory mock. */
  readonly VITE_API?: string;
}
