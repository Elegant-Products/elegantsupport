import type { ApiKey, WebhookDelivery, WebhookEndpoint } from "../../../shared/types";
import type { ApiClient } from "../client";
import { notBuilt } from "./not-built";
import { requestJson } from "./request";

function endpointPath(endpointId: string): string {
  return `/webhooks/${encodeURIComponent(endpointId)}`;
}

/** For developers: API keys, MCP connections and webhooks. */
export const developersApi: Pick<
  ApiClient,
  | "listApiKeys"
  | "createApiKey"
  | "revokeApiKey"
  | "getMcpServerUrl"
  | "listMcpConnections"
  | "revokeMcpConnection"
  | "listWebhookEndpoints"
  | "createWebhookEndpoint"
  | "setWebhookEndpointEnabled"
  | "updateWebhookEndpoint"
  | "rollWebhookSecret"
  | "sendWebhookTestEvent"
  | "listWebhookDeliveries"
  | "resendWebhookDelivery"
> = {
  listApiKeys: () => requestJson<ApiKey[]>("GET", "/api-keys"),
  createApiKey: (name) => requestJson<{ apiKey: ApiKey; secret: string }>("POST", "/api-keys", { name }),
  revokeApiKey: (apiKeyId) => requestJson<void>("DELETE", `/api-keys/${encodeURIComponent(apiKeyId)}`),
  getMcpServerUrl: () => notBuilt("getMcpServerUrl"),
  listMcpConnections: () => notBuilt("listMcpConnections"),
  revokeMcpConnection: () => notBuilt("revokeMcpConnection"),
  listWebhookEndpoints: () => requestJson<WebhookEndpoint[]>("GET", "/webhooks"),
  createWebhookEndpoint: (input) => requestJson<{ endpoint: WebhookEndpoint; secret: string }>("POST", "/webhooks", input),
  setWebhookEndpointEnabled: (endpointId, enabled) => requestJson<WebhookEndpoint>("PUT", `${endpointPath(endpointId)}/enabled`, { enabled }),
  updateWebhookEndpoint: (endpointId, input) => requestJson<WebhookEndpoint>("PUT", endpointPath(endpointId), input),
  rollWebhookSecret: (endpointId) => requestJson<{ endpoint: WebhookEndpoint; secret: string }>("POST", `${endpointPath(endpointId)}/secret`),
  sendWebhookTestEvent: (endpointId) => requestJson<WebhookDelivery>("POST", `${endpointPath(endpointId)}/test`),
  listWebhookDeliveries: (endpointId) => requestJson<WebhookDelivery[]>("GET", `${endpointPath(endpointId)}/deliveries`),
  resendWebhookDelivery: (deliveryId) => requestJson<WebhookDelivery>("POST", `/webhooks/deliveries/${encodeURIComponent(deliveryId)}/resend`),
};
