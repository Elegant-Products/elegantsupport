import { isSuccessCode } from "../../src/shared/webhooks";
import type { Ticket, WebhookEndpoint } from "../../src/shared/types";
import * as data from "../../src/web/api/mock/fixtures";
import { acceptedAnswer, deliveryHistory, webhookAnswers, webhookEndpoints } from "../../src/web/api/mock/webhook-fixtures";
import { randomToken } from "../../src/worker/auth/tokens";
import * as schema from "../../src/worker/db/schema";

/**
 * The demo's webhook endpoints and a few days of delivery history, from the mock's
 * fixtures. Each endpoint points at the reserved .example domain instead of the
 * mock's real-looking host (api.elegantproducts.ai → api.elegantproducts.example), so a local
 * install never sends demo events to a real service. Every endpoint gets a fresh
 * random secret, never shown to anyone.
 */

type Insert<Table extends { $inferInsert: unknown }> = Table["$inferInsert"];

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const workspaceId = data.workspace.id;

function ago(ms: number): string {
  return new Date(Date.now() - ms).toISOString();
}

/** "https://api.elegantproducts.ai/x" → "https://api.elegantproducts.example/x". */
function onExampleDomain(url: string): string {
  const parsed = new URL(url);
  const labels = parsed.hostname.split(".");
  labels[labels.length - 1] = "example";
  parsed.hostname = labels.join(".");
  return parsed.toString();
}

function requestBody(endpoint: WebhookEndpoint, step: number, ticket: Ticket, at: string): string {
  const event = endpoint.events[step % endpoint.events.length];
  const customer = data.customers.find((candidate) => candidate.id === ticket.customerId);
  const customerData = { id: ticket.customerId, name: ticket.customerName, email: customer?.email ?? null };
  const conversation = { id: ticket.id, number: ticket.number, subject: ticket.subject, status: ticket.status, channel: ticket.channel };
  let eventData: Record<string, unknown> = { conversation, customer: customerData };
  if (event === "customer.created") {
    eventData = { customer: customerData };
  }
  const payload = { id: `evt_demo_${endpoint.id}_${step}`, type: event, createdAt: at, workspaceId, test: false, data: eventData };
  return JSON.stringify(payload, null, 2);
}

export function webhookRows(): { webhookEndpoints: Insert<typeof schema.webhookEndpoints>[]; webhookDeliveries: Insert<typeof schema.webhookDeliveries>[] } {
  const endpoints: Insert<typeof schema.webhookEndpoints>[] = [];
  const deliveries: Insert<typeof schema.webhookDeliveries>[] = [];
  let ticketIndex = 0;
  for (const endpoint of webhookEndpoints) {
    endpoints.push({
      id: endpoint.id,
      workspaceId,
      url: onExampleDomain(endpoint.url),
      events: endpoint.events,
      enabled: endpoint.enabled,
      secret: `whsec_${randomToken().slice(0, 44)}${endpoint.secretHint}`,
      createdAt: endpoint.createdAt,
      trashedAt: endpoint.trashedAt,
      failedEventsInRow: 0,
    });
    const answer = webhookAnswers.get(endpoint.id) ?? acceptedAnswer;
    // A disabled endpoint's history stops when it was turned off, two days ago.
    let startsAgo = 25 * MINUTE;
    if (!endpoint.enabled) {
      startsAgo = 2 * 24 * HOUR;
    }
    const count = deliveryHistory[endpoint.id] ?? 0;
    for (let step = 0; step < count; step += 1) {
      const at = ago(startsAgo + step * 5 * HOUR);
      const ticket = data.tickets[ticketIndex % data.tickets.length];
      ticketIndex += 1;
      deliveries.push({
        id: `dlv_demo_${endpoint.id}_${step}`,
        workspaceId,
        endpointId: endpoint.id,
        event: endpoint.events[step % endpoint.events.length],
        trigger: "event",
        succeeded: isSuccessCode(answer.responseCode),
        responseCode: answer.responseCode,
        durationMs: answer.durationMs,
        requestBody: requestBody(endpoint, step, ticket, at),
        responseBody: answer.responseBody,
        at,
      });
    }
  }
  return { webhookEndpoints: endpoints, webhookDeliveries: deliveries };
}
