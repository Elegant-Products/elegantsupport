import type { AutomationTrigger, Id, WebhookEvent } from "../../shared/types";
import type { Db } from "../db/client";
import { runAutomationRules } from "../domain/automation-engine";

/**
 * Automations, webhooks and ratings, called by other areas. Owned by the
 * automations area, which replaces these bodies; everyone else only calls them.
 */

/**
 * Runs the workspace's automation rules for one ticket, in order (domain/automation-engine.ts).
 * Call it after the change that triggers it has landed. A rule that fails is logged and
 * never fails that change: the customer's email or the agent's click has already happened.
 */
export async function runAutomations(env: Env, db: Db, workspaceId: Id, trigger: AutomationTrigger, ticketId: Id): Promise<void> {
  try {
    await runAutomationRules(env, db, workspaceId, trigger, ticketId, new Date());
  } catch (error) {
    console.error("ElegantSupport automation rules failed", { workspaceId, trigger, ticketId, error });
  }
}

/** Queues a signed delivery of the event to every enabled endpoint that wants it. */
export async function emitWebhookEvent(_env: Env, _db: Db, _workspaceId: Id, _event: WebhookEvent, _payload: unknown): Promise<void> {
  // Filled in by the owning area.
}

/** A ticket just closed: asks its customer to rate the conversation, unless ratings are off or it was already rated. */
export async function askForRating(_env: Env, _db: Db, _workspaceId: Id, _ticketId: Id): Promise<void> {
  // Filled in by the owning area.
}
