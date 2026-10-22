import type { Id, Ticket, WebhookDelivery, WebhookDeliveryTrigger, WebhookEndpoint, WebhookEvent } from "../../../shared/types";
import { isSuccessCode, isValidWebhookUrl, WEBHOOK_EVENTS, WEBHOOK_TIMEOUT_SECONDS } from "../../../shared/webhooks";
import { ApiError } from "../client";
import { startsAsNewWorkspace } from "./new-workspace";
import { newId, notFound, store } from "./store";
import { registerMockTrashKind } from "./trash";

/**
 * Webhooks in the mock. Each endpoint has a pretend server behind it that
 * answers the same way every time: Zapier takes everything, the Lumen API is
 * down (503), and the staging server never answers. A new endpoint answers
 * 200. Deliveries are made up for the last few days so the log has history.
 */

/** What the pretend server behind an endpoint sends back. */
interface MockAnswer {
  responseCode: number | null;
  responseBody: string;
  /** Roughly how long it takes; each delivery varies a little. */
  durationMs: number;
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const MAX_DELIVERIES_PER_ENDPOINT = 50;

const acceptedAnswer: MockAnswer = { responseCode: 200, responseBody: '{"received":true}', durationMs: 180 };

const answers = new Map<Id, MockAnswer>([
  ["wh_zapier", { responseCode: 200, responseBody: '{"status":"success","attempt":"018f2c7e-5b1a"}', durationMs: 240 }],
  [
    "wh_lumen",
    {
      responseCode: 503,
      responseBody: "<html><head><title>503 Service Unavailable</title></head><body>The server is temporarily unable to handle your request.</body></html>",
      durationMs: 1200,
    },
  ],
  ["wh_staging", { responseCode: null, responseBody: "", durationMs: WEBHOOK_TIMEOUT_SECONDS * 1000 }],
]);

function ago(ms: number): string {
  return new Date(Date.now() - ms).toISOString();
}

let endpoints: WebhookEndpoint[] = [
  {
    id: "wh_zapier",
    url: "https://hooks.zapier.com/hooks/catch/18273645/bq7xk2/",
    events: ["conversation.created", "conversation.customer_replied", "conversation.status_changed"],
    enabled: true,
    secretHint: "9fQ2",
    createdAt: ago(40 * 24 * HOUR),
    lastDelivery: null,
    trashedAt: null,
  },
  {
    id: "wh_lumen",
    url: "https://api.lumenplugins.com/support/webhooks",
    events: ["conversation.assigned", "conversation.tag_added", "conversation.rated"],
    enabled: true,
    secretHint: "Lk7d",
    createdAt: ago(12 * 24 * HOUR),
    lastDelivery: null,
    trashedAt: null,
  },
  {
    id: "wh_staging",
    url: "https://staging.lumenplugins.com/hooks/elegantsupport",
    events: [...WEBHOOK_EVENTS],
    enabled: false,
    secretHint: "x03B",
    createdAt: ago(30 * 24 * HOUR),
    lastDelivery: null,
    trashedAt: null,
  },
];

let deliveries: WebhookDelivery[] = [];

// ---------- Payloads ----------

function ticketForPayload(index: number): Ticket {
  return store.tickets[index % store.tickets.length];
}

function customerOf(ticket: Ticket) {
  const customer = store.customers.find((candidate) => candidate.id === ticket.customerId);
  return { id: ticket.customerId, name: ticket.customerName, email: customer?.email ?? null };
}

function conversationOf(ticket: Ticket) {
  return { id: ticket.id, number: ticket.number, subject: ticket.subject, status: ticket.status, channel: ticket.channel };
}

/** The part of the payload that differs by event. */
function eventData(event: WebhookEvent, ticket: Ticket): Record<string, unknown> {
  const customer = customerOf(ticket);
  if (event === "customer.created") {
    return { customer };
  }
  const data: Record<string, unknown> = { conversation: conversationOf(ticket), customer };
  if (event === "conversation.status_changed") {
    data.change = { from: "open", to: ticket.status };
  }
  if (event === "conversation.assigned") {
    data.assignee = ticket.assignee;
  }
  if (event === "conversation.tag_added") {
    data.tagId = ticket.tagIds[0] ?? null;
  }
  if (event === "conversation.rated") {
    data.rating = { score: "good", comment: "Quick and clear, thanks!" };
  }
  return data;
}

function buildRequestBody(event: WebhookEvent, ticket: Ticket, createdAt: string, test: boolean): string {
  const payload = {
    id: newId("evt"),
    type: event,
    createdAt,
    workspaceId: store.workspace.id,
    test,
    data: eventData(event, ticket),
  };
  return JSON.stringify(payload, null, 2);
}

// ---------- Deliveries ----------

function answerFor(endpointId: Id): MockAnswer {
  return answers.get(endpointId) ?? acceptedAnswer;
}

/** A delivery's time varies a little around the server's usual speed; a timeout is always the full wait. */
function durationFor(answer: MockAnswer): number {
  if (answer.responseCode === null) {
    return answer.durationMs;
  }
  return Math.round(answer.durationMs * (0.7 + Math.random() * 0.6));
}

interface NewDelivery {
  endpointId: Id;
  event: WebhookEvent;
  trigger: WebhookDeliveryTrigger;
  requestBody: string;
  at: string;
}

/** Sends a request to the endpoint's pretend server, logs it, and makes it the endpoint's last delivery. */
function deliver(input: NewDelivery): WebhookDelivery {
  const answer = answerFor(input.endpointId);
  const delivery: WebhookDelivery = {
    id: newId("dlv"),
    endpointId: input.endpointId,
    event: input.event,
    trigger: input.trigger,
    at: input.at,
    succeeded: isSuccessCode(answer.responseCode),
    responseCode: answer.responseCode,
    durationMs: durationFor(answer),
    requestBody: input.requestBody,
    responseBody: answer.responseBody,
  };
  deliveries = [delivery, ...deliveries];
  keepRecentDeliveries(input.endpointId);
  updateLastDelivery(input.endpointId);
  return delivery;
}

function deliveriesOf(endpointId: Id): WebhookDelivery[] {
  const found: WebhookDelivery[] = [];
  for (const delivery of deliveries) {
    if (delivery.endpointId === endpointId) {
      found.push(delivery);
    }
  }
  return found.sort((a, b) => b.at.localeCompare(a.at));
}

/** The log keeps an endpoint's newest deliveries only. */
function keepRecentDeliveries(endpointId: Id): void {
  const tooOld = new Set<Id>();
  for (const delivery of deliveriesOf(endpointId).slice(MAX_DELIVERIES_PER_ENDPOINT)) {
    tooOld.add(delivery.id);
  }
  deliveries = deliveries.filter((delivery) => !tooOld.has(delivery.id));
}

function updateLastDelivery(endpointId: Id): void {
  const endpoint = findEndpoint(endpointId);
  const newest = deliveriesOf(endpointId)[0];
  if (!newest) {
    endpoint.lastDelivery = null;
    return;
  }
  endpoint.lastDelivery = { at: newest.at, succeeded: newest.succeeded, responseCode: newest.responseCode };
}

/** A few days of history: one event every few hours, from each endpoint's own events. */
function seedDeliveries(): void {
  const historyFor: Record<string, number> = { wh_zapier: 14, wh_lumen: 8, wh_staging: 3 };
  let ticketIndex = 0;
  for (const endpoint of endpoints) {
    const count = historyFor[endpoint.id] ?? 0;
    // A disabled endpoint's history stops when it was turned off, two days ago.
    const startsAgo = endpoint.enabled ? 25 * MINUTE : 2 * 24 * HOUR;
    for (let step = 0; step < count; step += 1) {
      const event = endpoint.events[step % endpoint.events.length];
      const at = ago(startsAgo + step * 5 * HOUR);
      const ticket = ticketForPayload(ticketIndex);
      ticketIndex += 1;
      deliver({ endpointId: endpoint.id, event, trigger: "event", requestBody: buildRequestBody(event, ticket, at, false), at });
    }
  }
}

// A brand-new workspace (?seed=new) has no endpoints yet, and no tickets to build their history from.
if (startsAsNewWorkspace()) {
  endpoints = [];
}
seedDeliveries();

// ---------- API ----------

function findEndpoint(endpointId: Id): WebhookEndpoint {
  return endpoints.find((endpoint) => endpoint.id === endpointId) ?? notFound("webhook endpoint");
}

/** An endpoint that isn't in Trash, for every change except the Trash calls. */
function findUsableEndpoint(endpointId: Id): WebhookEndpoint {
  const endpoint = findEndpoint(endpointId);
  if (endpoint.trashedAt !== null) {
    throw new ApiError("This endpoint is in Trash. Restore it from Trash first.", 409);
  }
  return endpoint;
}

function newSecret(): string {
  return `whsec_${crypto.randomUUID().replace(/-/g, "")}`;
}

function lastFour(secret: string): string {
  return secret.slice(-4);
}

export function listWebhookEndpoints(): WebhookEndpoint[] {
  return endpoints.filter((endpoint) => endpoint.trashedAt === null);
}

/** Checks a new or changed endpoint. `endpointId` is the one being changed, which may keep its own URL; null for a new one. */
function checkEndpointInput(url: string, events: WebhookEvent[], endpointId: Id | null): void {
  if (!isValidWebhookUrl(url)) {
    throw new ApiError("Enter an https address, like https://example.com/webhooks.", 400);
  }
  if (events.length === 0) {
    throw new ApiError("Choose at least one event to send.", 400);
  }
  const taken = endpoints.some((endpoint) => endpoint.id !== endpointId && endpoint.url === url.trim() && endpoint.trashedAt === null);
  if (taken) {
    throw new ApiError("This URL already receives events. Change the existing endpoint instead.", 409);
  }
}

export function createWebhookEndpoint(url: string, events: WebhookEvent[]): { endpoint: WebhookEndpoint; secret: string } {
  checkEndpointInput(url, events, null);
  const secret = newSecret();
  const endpoint: WebhookEndpoint = {
    id: newId("wh"),
    url: url.trim(),
    events: [...events],
    enabled: true,
    secretHint: lastFour(secret),
    createdAt: new Date().toISOString(),
    lastDelivery: null,
    trashedAt: null,
  };
  endpoints = [...endpoints, endpoint];
  return { endpoint, secret };
}

/** The secret, the enabled switch and the delivery log stay; only where events go and which ones change. */
export function updateWebhookEndpoint(endpointId: Id, url: string, events: WebhookEvent[]): WebhookEndpoint {
  const endpoint = findUsableEndpoint(endpointId);
  checkEndpointInput(url, events, endpointId);
  endpoint.url = url.trim();
  endpoint.events = [...events];
  return endpoint;
}

export function setWebhookEndpointEnabled(endpointId: Id, enabled: boolean): WebhookEndpoint {
  const endpoint = findUsableEndpoint(endpointId);
  endpoint.enabled = enabled;
  return endpoint;
}

export function rollWebhookSecret(endpointId: Id): { endpoint: WebhookEndpoint; secret: string } {
  const endpoint = findUsableEndpoint(endpointId);
  const secret = newSecret();
  endpoint.secretHint = lastFour(secret);
  return { endpoint, secret };
}

export function sendWebhookTestEvent(endpointId: Id): WebhookDelivery {
  const endpoint = findUsableEndpoint(endpointId);
  const event = endpoint.events[0];
  const at = new Date().toISOString();
  return deliver({ endpointId, event, trigger: "test", requestBody: buildRequestBody(event, ticketForPayload(0), at, true), at });
}

export function listWebhookDeliveries(endpointId: Id): WebhookDelivery[] {
  findEndpoint(endpointId);
  return deliveriesOf(endpointId);
}

export function resendWebhookDelivery(deliveryId: Id): WebhookDelivery {
  const original = deliveries.find((delivery) => delivery.id === deliveryId) ?? notFound("delivery");
  findUsableEndpoint(original.endpointId);
  return deliver({
    endpointId: original.endpointId,
    event: original.event,
    trigger: "resend",
    requestBody: original.requestBody,
    at: new Date().toISOString(),
  });
}

/** An endpoint in Trash is sent nothing; deleting it for good deletes its log too. */
export function registerWebhookTrashKind(): void {
  registerMockTrashKind("webhookEndpoint", {
    records: () => endpoints,
    deleteForever: (endpoint) => {
      endpoints = endpoints.filter((candidate) => candidate.id !== endpoint.id);
      deliveries = deliveries.filter((delivery) => delivery.endpointId !== endpoint.id);
      answers.delete(endpoint.id);
    },
  });
}
