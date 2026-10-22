import { createWorker } from "./create-worker";

/**
 * The open app's Worker: the handlers from create-worker.ts with nothing added, and the
 * realtime Durable Object, which wrangler.jsonc binds by its export name.
 * A host imports "elegantsupport/worker" (host.ts) instead and builds its own.
 */
export { WorkspaceRealtime } from "./realtime/workspace-realtime";

export default createWorker();
