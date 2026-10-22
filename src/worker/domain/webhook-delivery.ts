import { and, desc, eq, isNull, notInArray } from "drizzle-orm";
import { isSuccessCode, WEBHOOK_TIMEOUT_SECONDS } from "../../shared/webhooks";
import type { Id, WebhookDelivery, WebhookDeliveryTrigger, WebhookEvent } from "../../shared/types";
import { bytesToHex } from "../auth/tokens";
import type { Db } from "../db/client";
import { webhookDeliveries, webhookEndpoints } from "../db/schema";
import { enqueueJob, isLastAttempt, type JobHandler } from "../jobs/run-jobs";
import { newId } from "../lib/ids";
import { isoTime } from "../lib/time";
import { isAllowedWebhookUrl } from "../lib/webhook-urls";

/**
 * Sending webhooks: signing a request, sending it, logging how it went, and the job
 * that sends real events with retries.
 *
 * Every request carries:
 *   ElegantSupport-Event: conversation.created
 *   ElegantSupport-Delivery: <the delivery's id, as in the log>
 *   ElegantSupport-Signature: t=<unix seconds>,v1=<hex HMAC-SHA256 of "<t>.<body>" with the endpoint's secret>
 * A receiver recomputes v1 over the raw body and refuses old timestamps (say, over 5
 * minutes) so a captured request can't be replayed. Each try is signed afresh.
 *
 * An event's delivery is a job: a failure (no 2xx answer within 10 seconds) is retried
 * after 1, 5, 30, 120 and 480 minutes. An endpoint that lets 5 events in a row run out
 * of retries is turned off; a delivery that works resets the count.
 */

export const WEBHOOK_JOB_KIND = "webhook.deliver";

type EndpointRow = typeof webhookEndpoints.$inferSelect;
type DeliveryRow = typeof webhookDeliveries.$inferSelect;

const MAX_DELIVERIES_PER_ENDPOINT = 50;
const MAX_RESPONSE_LENGTH = 4000;
export const FAILED_EVENTS_BEFORE_TURNING_OFF = 5;

export function toWebhookDelivery(row: DeliveryRow): WebhookDelivery {
  return {
    id: row.id,
    endpointId: row.endpointId,
    event: row.event,
    trigger: row.trigger,
    at: row.at,
    succeeded: row.succeeded,
    responseCode: row.responseCode,
    durationMs: row.durationMs,
    requestBody: row.requestBody,
    responseBody: row.responseBody,
  };
}

// ---------- Signing ----------

async function hmacHex(secret: string, message: string): Promise<string> {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signature = await crypto.subtle.sign("HMAC", key, encoder.encode(message));
  return bytesToHex(new Uint8Array(signature));
}

/** The ElegantSupport-Signature header for a body sent at `now`. */
export async function signatureHeader(secret: string, body: string, now: Date): Promise<string> {
  const timestamp = Math.floor(now.getTime() / 1000);
  return `t=${timestamp},v1=${await hmacHex(secret, `${timestamp}.${body}`)}`;
}

// ---------- Sending ----------

interface Answer {
  responseCode: number | null;
  responseBody: string;
}

async function post(endpoint: EndpointRow, event: WebhookEvent, deliveryId: Id, body: string, now: Date): Promise<Answer> {
  if (!isAllowedWebhookUrl(endpoint.url)) {
    return { responseCode: null, responseBody: "" };
  }
  try {
    const response = await fetch(endpoint.url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "User-Agent": "ElegantSupport-Webhooks/1",
        "ElegantSupport-Event": event,
        "ElegantSupport-Delivery": deliveryId,
        "ElegantSupport-Signature": await signatureHeader(endpoint.secret, body, now),
      },
      body,
      redirect: "manual",
      signal: AbortSignal.timeout(WEBHOOK_TIMEOUT_SECONDS * 1000),
    });
    const text = await response.text();
    return { responseCode: response.status, responseBody: text.slice(0, MAX_RESPONSE_LENGTH) };
  } catch {
    // No answer in time, or the address couldn't be reached.
    return { responseCode: null, responseBody: "" };
  }
}

/** The log keeps each endpoint's newest 50 deliveries. */
async function keepRecentDeliveries(db: Db, endpointId: Id): Promise<void> {
  const recent = db
    .select({ id: webhookDeliveries.id })
    .from(webhookDeliveries)
    .where(eq(webhookDeliveries.endpointId, endpointId))
    .orderBy(desc(webhookDeliveries.at))
    .limit(MAX_DELIVERIES_PER_ENDPOINT);
  await db.delete(webhookDeliveries).where(and(eq(webhookDeliveries.endpointId, endpointId), notInArray(webhookDeliveries.id, recent)));
}

export interface DeliveryRequest {
  event: WebhookEvent;
  trigger: WebhookDeliveryTrigger;
  body: string;
}

/** Sends one signed request now, logs it, and returns how it went. */
export async function deliver(db: Db, endpoint: EndpointRow, request: DeliveryRequest): Promise<WebhookDelivery> {
  const deliveryId = newId("dlv");
  const startedAt = new Date();
  const answer = await post(endpoint, request.event, deliveryId, request.body, startedAt);
  const [row] = await db
    .insert(webhookDeliveries)
    .values({
      id: deliveryId,
      workspaceId: endpoint.workspaceId,
      endpointId: endpoint.id,
      event: request.event,
      trigger: request.trigger,
      succeeded: isSuccessCode(answer.responseCode),
      responseCode: answer.responseCode,
      durationMs: Date.now() - startedAt.getTime(),
      requestBody: request.body,
      responseBody: answer.responseBody,
      at: isoTime(startedAt),
    })
    .returning();
  await keepRecentDeliveries(db, endpoint.id);
  return toWebhookDelivery(row);
}

// ---------- Real events ----------

interface WebhookJobPayload {
  endpointId: Id;
  event: WebhookEvent;
  body: string;
}

/** Queues one delivery job per enabled endpoint (not in Trash) that subscribes to the event. */
export async function queueEvent(db: Db, workspaceId: Id, event: WebhookEvent, body: string, now: Date): Promise<void> {
  const endpoints = await db
    .select()
    .from(webhookEndpoints)
    .where(and(eq(webhookEndpoints.workspaceId, workspaceId), eq(webhookEndpoints.enabled, true), isNull(webhookEndpoints.trashedAt)));
  for (const endpoint of endpoints) {
    if (!endpoint.events.includes(event)) {
      continue;
    }
    const payload: WebhookJobPayload = { endpointId: endpoint.id, event, body };
    await enqueueJob(db, workspaceId, WEBHOOK_JOB_KIND, payload, now);
  }
}

/** One more event used up its retries. The fifth in a row turns the endpoint off. */
async function countFailedEvent(db: Db, endpoint: EndpointRow): Promise<void> {
  const failedInRow = endpoint.failedEventsInRow + 1;
  await db
    .update(webhookEndpoints)
    .set({ failedEventsInRow: failedInRow, enabled: failedInRow < FAILED_EVENTS_BEFORE_TURNING_OFF })
    .where(eq(webhookEndpoints.id, endpoint.id));
}

/** The job: sends the event if the endpoint still wants it. A failure throws, so the job runner retries it. */
export const deliverWebhookEvent: JobHandler = async (db, _env, job) => {
  const { endpointId, event, body } = job.payload as WebhookJobPayload;
  const endpoint = await db.query.webhookEndpoints.findFirst({
    where: and(eq(webhookEndpoints.workspaceId, job.workspaceId), eq(webhookEndpoints.id, endpointId)),
  });
  // Turned off, moved to Trash or deleted since the event: it is sent nothing.
  if (!endpoint || !endpoint.enabled || endpoint.trashedAt !== null) {
    return;
  }
  const delivery = await deliver(db, endpoint, { event, trigger: "event", body });
  if (delivery.succeeded) {
    if (endpoint.failedEventsInRow > 0) {
      await db.update(webhookEndpoints).set({ failedEventsInRow: 0 }).where(eq(webhookEndpoints.id, endpoint.id));
    }
    return;
  }
  if (isLastAttempt(job)) {
    await countFailedEvent(db, endpoint);
  }
  if (delivery.responseCode === null) {
    throw new Error("The endpoint didn't answer in time.");
  }
  throw new Error(`The endpoint answered HTTP ${delivery.responseCode}.`);
};
