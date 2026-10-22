import type { WebhookEvent } from "./types";

/**
 * Webhooks: the events an endpoint can subscribe to, in the order the
 * settings list them, and the address rule. The web app and (later) the
 * Worker both use this.
 */

export const WEBHOOK_EVENTS: WebhookEvent[] = [
  "conversation.created",
  "conversation.customer_replied",
  "conversation.agent_replied",
  "conversation.status_changed",
  "conversation.assigned",
  "conversation.tag_added",
  "conversation.rated",
  "customer.created",
];

/** How long an endpoint has to answer before the delivery counts as failed. */
export const WEBHOOK_TIMEOUT_SECONDS = 10;

/** Events are only sent over https, to a real host name. */
export function isValidWebhookUrl(value: string): boolean {
  try {
    const url = new URL(value.trim());
    return url.protocol === "https:" && url.hostname.includes(".");
  } catch {
    return false;
  }
}

/** A delivery counts as received when the endpoint answers with a 2xx code. */
export function isSuccessCode(responseCode: number | null): boolean {
  return responseCode !== null && responseCode >= 200 && responseCode < 300;
}
