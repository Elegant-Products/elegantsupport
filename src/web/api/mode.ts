/**
 * Which backend the dashboard talks to: the in-memory mock (the default, until the Worker
 * covers everything) or the Worker's API. VITE_API=http picks the Worker; see the README.
 * In its own file so code the mock itself loads (embed.ts) can read it; api/index.ts
 * re-exports it.
 */
export const usesMockApi = import.meta.env.VITE_API !== "http";
