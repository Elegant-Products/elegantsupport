import type { Id, WebhookEndpoint } from "../../../shared/types";
import { WEBHOOK_EVENTS, WEBHOOK_TIMEOUT_SECONDS } from "../../../shared/webhooks";

/**
 * Elegant Products' webhook endpoints, the pretend servers behind them, and how much
 * delivery history each has. The mock (webhooks.ts) and the local seed both read these.
 */

/** What the pretend server behind an endpoint sends back. */
export interface MockAnswer {
  responseCode: number | null;
  responseBody: string;
  /** Roughly how long it takes; each delivery varies a little. */
  durationMs: number;
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

export const acceptedAnswer: MockAnswer = { responseCode: 200, responseBody: '{"received":true}', durationMs: 180 };

export const webhookAnswers = new Map<Id, MockAnswer>([
  ["wh_zapier", { responseCode: 200, responseBody: '{"status":"success","attempt":"018f2c7e-5b1a"}', durationMs: 240 }],
  [
    "wh_elegant",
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

export const webhookEndpoints: WebhookEndpoint[] = [
  {
    id: "wh_zapier",
    url: "https://hooks.zapier.example/hooks/catch/18273645/bq7xk2/",
    events: ["conversation.created", "conversation.customer_replied", "conversation.status_changed"],
    enabled: true,
    secretHint: "9fQ2",
    createdAt: ago(40 * 24 * HOUR),
    lastDelivery: null,
    trashedAt: null,
  },
  {
    id: "wh_elegant",
    url: "https://api.elegantproducts.ai/support/webhooks",
    events: ["conversation.assigned", "conversation.tag_added", "conversation.rated"],
    enabled: true,
    secretHint: "Lk7d",
    createdAt: ago(12 * 24 * HOUR),
    lastDelivery: null,
    trashedAt: null,
  },
  {
    id: "wh_staging",
    url: "https://staging.elegantproducts.ai/hooks/elegantsupport",
    events: [...WEBHOOK_EVENTS],
    enabled: false,
    secretHint: "x03B",
    createdAt: ago(30 * 24 * HOUR),
    lastDelivery: null,
    trashedAt: null,
  },
];

/** How many past deliveries each endpoint's log starts with. */
export const deliveryHistory: Record<string, number> = { wh_zapier: 14, wh_elegant: 8, wh_staging: 3 };
