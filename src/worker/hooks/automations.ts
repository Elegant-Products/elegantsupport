import type { AutomationTrigger, Id, WebhookEvent } from "../../shared/types";
import type { Db } from "../db/client";
import { runAutomationRules } from "../domain/automation-engine";
import { cancelRatingEmail, scheduleRatingEmail } from "../domain/rating-requests";
import { emitEvent } from "../domain/webhooks";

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
    console.error("Elegant Support automation rules failed", { workspaceId, trigger, ticketId, error });
  }
}

/**
 * Queues a signed delivery of the event to every enabled endpoint that wants it
 * (domain/webhooks.ts), which wraps `payload` in the envelope (id, type, time) and
 * signs it. `payload` is the event's `data`; for an event about a conversation, use
 * emitConversationEvent (domain/ticket-effects.ts) so every event has the same shape.
 * Deliveries go out within a minute, by the job cron.
 */
export async function emitWebhookEvent(_env: Env, db: Db, workspaceId: Id, event: WebhookEvent, payload: unknown): Promise<void> {
  try {
    await emitEvent(db, workspaceId, event, payload, new Date());
  } catch (error) {
    console.error("Elegant Support couldn't queue a webhook event", { workspaceId, event, error });
  }
}

/**
 * A ticket just closed: asks its customer to rate the conversation after the
 * workspace's delay (domain/rating-requests.ts), unless ratings are off or it was
 * already rated. Like runAutomations, a failure is logged and never fails the close.
 */
export async function askForRating(_env: Env, db: Db, workspaceId: Id, ticketId: Id): Promise<void> {
  try {
    await scheduleRatingEmail(db, workspaceId, ticketId, new Date());
  } catch (error) {
    console.error("Elegant Support couldn't queue the rating email", { workspaceId, ticketId, error });
  }
}

/** A ticket was closed with "Don't send": an earlier close's rating email, if one still waits, isn't sent either. */
export async function closeWithoutRating(db: Db, workspaceId: Id, ticketId: Id): Promise<void> {
  try {
    await cancelRatingEmail(db, workspaceId, ticketId);
  } catch (error) {
    console.error("Elegant Support couldn't cancel the rating email", { workspaceId, ticketId, error });
  }
}
