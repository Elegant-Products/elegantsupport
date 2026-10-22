import type { AutomationTrigger, Id, WebhookEvent } from "../../shared/types";
import type { Db } from "../db/client";

/**
 * Automations, webhooks and ratings, called by other areas. Owned by the
 * automations area, which replaces these bodies; everyone else only calls them.
 */

/** Runs the workspace's automation rules for one ticket, in order. */
export async function runAutomations(_env: Env, _db: Db, _workspaceId: Id, _trigger: AutomationTrigger, _ticketId: Id): Promise<void> {
  // Filled in by the owning area.
}

/** Queues a signed delivery of the event to every enabled endpoint that wants it. */
export async function emitWebhookEvent(_env: Env, _db: Db, _workspaceId: Id, _event: WebhookEvent, _payload: unknown): Promise<void> {
  // Filled in by the owning area.
}

/** A ticket just closed: asks its customer to rate the conversation, unless ratings are off or it was already rated. */
export async function askForRating(_env: Env, _db: Db, _workspaceId: Id, _ticketId: Id): Promise<void> {
  // Filled in by the owning area.
}
