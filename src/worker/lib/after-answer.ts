import { waitUntil } from "cloudflare:workers";

/**
 * Keeps `work` running once the request has its answer, so the person who sent it doesn't
 * wait for it. Only for work the answer doesn't depend on: a failure is logged, and nobody
 * hears about it. `what` names the work in that log line.
 */
export function runAfterAnswer(what: string, work: Promise<void>): void {
  waitUntil(
    work.catch((error: unknown) => {
      console.error(`Elegant Support couldn't finish ${what}`, error);
    }),
  );
}
