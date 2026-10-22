import { and, desc, eq, isNull, ne } from "drizzle-orm";
import type { Id, WebhookDelivery, WebhookDeliveryResult, WebhookEndpoint, WebhookEvent } from "../../shared/types";
import { bytesToHex } from "../auth/tokens";
import type { Db } from "../db/client";
import { tickets, webhookDeliveries, webhookEndpoints } from "../db/schema";
import { notFound, RequestError } from "../lib/errors";
import { newId } from "../lib/ids";
import { isoTime } from "../lib/time";
import { isAllowedWebhookUrl } from "../lib/webhook-urls";
import { deliver, queueEvent, toWebhookDelivery } from "./webhook-delivery";
import { conversationWebhookData } from "./ticket-effects";
import { getTicketSummary } from "./ticket-records";

/**
 * Webhook endpoints and their delivery logs, with the mock's rules (src/web/api/mock/webhooks.ts).
 * The signing secret is kept to sign deliveries; the API shows it once, when it is
 * created or rolled, and its last four characters after that. Endpoints go to Trash
 * through the Trash calls; one in Trash is sent nothing and can't be changed.
 */

type EndpointRow = typeof webhookEndpoints.$inferSelect;

function newSecret(): string {
  return `whsec_${bytesToHex(crypto.getRandomValues(new Uint8Array(24)))}`;
}

async function lastDeliveryOf(db: Db, endpointId: Id): Promise<WebhookDeliveryResult | null> {
  const newest = await db.query.webhookDeliveries.findFirst({
    where: eq(webhookDeliveries.endpointId, endpointId),
    orderBy: desc(webhookDeliveries.at),
  });
  if (!newest) {
    return null;
  }
  return { at: newest.at, succeeded: newest.succeeded, responseCode: newest.responseCode };
}

async function toWebhookEndpoint(db: Db, row: EndpointRow): Promise<WebhookEndpoint> {
  return {
    id: row.id,
    url: row.url,
    events: row.events,
    enabled: row.enabled,
    secretHint: row.secret.slice(-4),
    createdAt: row.createdAt,
    lastDelivery: await lastDeliveryOf(db, row.id),
    trashedAt: row.trashedAt,
  };
}

async function findEndpoint(db: Db, workspaceId: Id, endpointId: Id): Promise<EndpointRow> {
  const row = await db.query.webhookEndpoints.findFirst({ where: and(eq(webhookEndpoints.workspaceId, workspaceId), eq(webhookEndpoints.id, endpointId)) });
  if (!row) {
    throw notFound("webhook endpoint");
  }
  return row;
}

/** An endpoint that isn't in Trash, for every change except the Trash calls. */
async function findUsableEndpoint(db: Db, workspaceId: Id, endpointId: Id): Promise<EndpointRow> {
  const row = await findEndpoint(db, workspaceId, endpointId);
  if (row.trashedAt !== null) {
    throw new RequestError(409, "This endpoint is in Trash. Restore it from Trash first.");
  }
  return row;
}

/** Checks a new or changed endpoint. `endpointId` is the one being changed, which may keep its own URL; null for a new one. */
async function checkEndpointInput(db: Db, workspaceId: Id, url: string, events: WebhookEvent[], endpointId: Id | null): Promise<void> {
  if (!isAllowedWebhookUrl(url)) {
    throw new RequestError(400, "Enter a public https address, like https://example.com/webhooks. Addresses on a private network can't receive events.");
  }
  if (events.length === 0) {
    throw new RequestError(400, "Choose at least one event to send.");
  }
  let others = and(eq(webhookEndpoints.workspaceId, workspaceId), eq(webhookEndpoints.url, url.trim()), isNull(webhookEndpoints.trashedAt));
  if (endpointId) {
    others = and(others, ne(webhookEndpoints.id, endpointId));
  }
  const taken = await db.query.webhookEndpoints.findFirst({ where: others });
  if (taken) {
    throw new RequestError(409, "This URL already receives events. Change the existing endpoint instead.");
  }
}

function uniqueEvents(events: WebhookEvent[]): WebhookEvent[] {
  return [...new Set(events)];
}

export async function listWebhookEndpoints(db: Db, workspaceId: Id): Promise<WebhookEndpoint[]> {
  const rows = await db
    .select()
    .from(webhookEndpoints)
    .where(and(eq(webhookEndpoints.workspaceId, workspaceId), isNull(webhookEndpoints.trashedAt)))
    .orderBy(webhookEndpoints.createdAt);
  const endpoints: WebhookEndpoint[] = [];
  for (const row of rows) {
    endpoints.push(await toWebhookEndpoint(db, row));
  }
  return endpoints;
}

export interface EndpointInput {
  url: string;
  events: WebhookEvent[];
}

export async function createWebhookEndpoint(db: Db, workspaceId: Id, input: EndpointInput, now: Date): Promise<{ endpoint: WebhookEndpoint; secret: string }> {
  await checkEndpointInput(db, workspaceId, input.url, input.events, null);
  const secret = newSecret();
  const [row] = await db
    .insert(webhookEndpoints)
    .values({
      id: newId("wh"),
      workspaceId,
      url: input.url.trim(),
      events: uniqueEvents(input.events),
      enabled: true,
      secret,
      createdAt: isoTime(now),
      trashedAt: null,
      failedEventsInRow: 0,
    })
    .returning();
  return { endpoint: await toWebhookEndpoint(db, row), secret };
}

/** Where events go and which ones. The secret, the enabled switch and the delivery log stay. */
export async function updateWebhookEndpoint(db: Db, workspaceId: Id, endpointId: Id, input: EndpointInput): Promise<WebhookEndpoint> {
  await findUsableEndpoint(db, workspaceId, endpointId);
  await checkEndpointInput(db, workspaceId, input.url, input.events, endpointId);
  const [row] = await db
    .update(webhookEndpoints)
    .set({ url: input.url.trim(), events: uniqueEvents(input.events) })
    .where(and(eq(webhookEndpoints.workspaceId, workspaceId), eq(webhookEndpoints.id, endpointId)))
    .returning();
  return toWebhookEndpoint(db, row);
}

/** Turning an endpoint back on gives it a fresh start: its count of failed events goes back to zero. */
export async function setWebhookEndpointEnabled(db: Db, workspaceId: Id, endpointId: Id, enabled: boolean): Promise<WebhookEndpoint> {
  await findUsableEndpoint(db, workspaceId, endpointId);
  const [row] = await db
    .update(webhookEndpoints)
    .set({ enabled, failedEventsInRow: 0 })
    .where(and(eq(webhookEndpoints.workspaceId, workspaceId), eq(webhookEndpoints.id, endpointId)))
    .returning();
  return toWebhookEndpoint(db, row);
}

export async function rollWebhookSecret(db: Db, workspaceId: Id, endpointId: Id): Promise<{ endpoint: WebhookEndpoint; secret: string }> {
  await findUsableEndpoint(db, workspaceId, endpointId);
  const secret = newSecret();
  const [row] = await db
    .update(webhookEndpoints)
    .set({ secret })
    .where(and(eq(webhookEndpoints.workspaceId, workspaceId), eq(webhookEndpoints.id, endpointId)))
    .returning();
  return { endpoint: await toWebhookEndpoint(db, row), secret };
}

// ---------- Event bodies ----------

/** Every delivery's JSON: the event, when it happened, the workspace, and the event's data. */
export function eventBody(workspaceId: Id, event: WebhookEvent, data: unknown, now: Date, test: boolean): string {
  const payload = { id: newId("evt"), type: event, createdAt: isoTime(now), workspaceId, test, data };
  return JSON.stringify(payload, null, 2);
}

/** A conversation for a test event when the workspace has none yet. */
const EXAMPLE_CONVERSATION = {
  conversation: { id: "tk_example", number: 1, subject: "An example conversation", status: "open", channel: "email" },
  customer: { id: "cu_example", name: "Alex Example", email: "alex@example.com" },
};

/** Made-up data for a test event, about the workspace's newest conversation when it has one. */
async function sampleData(db: Db, workspaceId: Id, event: WebhookEvent): Promise<Record<string, unknown>> {
  const newest = await db.query.tickets.findFirst({
    where: and(eq(tickets.workspaceId, workspaceId), isNull(tickets.trashedAt)),
    orderBy: desc(tickets.createdAt),
  });
  let data: Record<string, unknown> = EXAMPLE_CONVERSATION;
  let status = "open";
  if (newest) {
    data = await conversationWebhookData(db, workspaceId, await getTicketSummary(db, workspaceId, newest.id));
    status = newest.status;
  }
  if (event === "customer.created") {
    return { customer: data.customer };
  }
  const extras: Partial<Record<WebhookEvent, Record<string, unknown>>> = {
    "conversation.status_changed": { change: { from: "open", to: status } },
    "conversation.assigned": { assignee: { kind: "none" } },
    "conversation.tag_added": { tagId: null },
    "conversation.rated": { rating: { score: "good", comment: "Quick and clear, thanks!" } },
  };
  return { ...data, ...extras[event] };
}

// ---------- Deliveries ----------

/** Sends the endpoint's first event, with made-up data marked "test": true, and returns how it went. */
export async function sendWebhookTestEvent(db: Db, workspaceId: Id, endpointId: Id, now: Date): Promise<WebhookDelivery> {
  const endpoint = await findUsableEndpoint(db, workspaceId, endpointId);
  const event = endpoint.events[0];
  const body = eventBody(workspaceId, event, await sampleData(db, workspaceId, event), now, true);
  return deliver(db, endpoint, { event, trigger: "test", body });
}

/** The endpoint's recent deliveries, newest first. An endpoint in Trash still shows its log. */
export async function listWebhookDeliveries(db: Db, workspaceId: Id, endpointId: Id): Promise<WebhookDelivery[]> {
  await findEndpoint(db, workspaceId, endpointId);
  const rows = await db.select().from(webhookDeliveries).where(eq(webhookDeliveries.endpointId, endpointId)).orderBy(desc(webhookDeliveries.at));
  return rows.map(toWebhookDelivery);
}

/** Sends a logged request again, with the same body, signed afresh. */
export async function resendWebhookDelivery(db: Db, workspaceId: Id, deliveryId: Id): Promise<WebhookDelivery> {
  const original = await db.query.webhookDeliveries.findFirst({
    where: and(eq(webhookDeliveries.workspaceId, workspaceId), eq(webhookDeliveries.id, deliveryId)),
  });
  if (!original) {
    throw notFound("delivery");
  }
  const endpoint = await findUsableEndpoint(db, workspaceId, original.endpointId);
  return deliver(db, endpoint, { event: original.event, trigger: "resend", body: original.requestBody });
}

/** emitWebhookEvent's body: one signed delivery job per endpoint that wants the event. */
export async function emitEvent(db: Db, workspaceId: Id, event: WebhookEvent, data: unknown, now: Date): Promise<void> {
  await queueEvent(db, workspaceId, event, eventBody(workspaceId, event, data, now, false), now);
}
