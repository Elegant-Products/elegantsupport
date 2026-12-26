import type {
  ApiKey,
  McpConnection,
  McpConsentDecision,
  McpConsentRequest,
  SiteConnectionDecision,
  SiteConnectionRequest,
  SiteWorkspace,
  WebhookDelivery,
  WebhookEndpoint,
} from "../../../shared/types";
import type { ApiClient } from "../client";
import { queryString, requestJson } from "./request";

function endpointPath(endpointId: string): string {
  return `/webhooks/${encodeURIComponent(endpointId)}`;
}

/** For developers: API keys, MCP connections, connected WordPress sites and webhooks. */
export const developersApi: Pick<
  ApiClient,
  | "listApiKeys"
  | "createApiKey"
  | "revokeApiKey"
  | "getMcpServerUrl"
  | "listMcpConnections"
  | "revokeMcpConnection"
  | "getMcpConsent"
  | "allowMcpConsent"
  | "denyMcpConsent"
  | "getSiteConnection"
  | "allowSiteConnection"
  | "openSiteWorkspace"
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
  getMcpServerUrl: async () => (await requestJson<{ url: string }>("GET", "/mcp/server-url")).url,
  listMcpConnections: () => requestJson<McpConnection[]>("GET", "/mcp/connections"),
  revokeMcpConnection: (connectionId) => requestJson<void>("DELETE", `/mcp/connections/${encodeURIComponent(connectionId)}`),
  getMcpConsent: (request) => requestJson<McpConsentRequest>("GET", `/mcp/consent${queryString({ request })}`),
  allowMcpConsent: (input) => requestJson<McpConsentDecision>("POST", "/mcp/consent/allow", input),
  denyMcpConsent: (handle) => requestJson<McpConsentDecision>("POST", "/mcp/consent/deny", { handle }),
  getSiteConnection: (returnUrl) => requestJson<SiteConnectionRequest>("GET", `/site-connection${queryString({ returnUrl })}`),
  allowSiteConnection: (input) => requestJson<SiteConnectionDecision>("POST", "/site-connection/allow", input),
  openSiteWorkspace: (workspaceKey) => requestJson<SiteWorkspace>("POST", "/site-connection/open-workspace", { workspaceKey }),
  listWebhookEndpoints: () => requestJson<WebhookEndpoint[]>("GET", "/webhooks"),
  createWebhookEndpoint: (input) => requestJson<{ endpoint: WebhookEndpoint; secret: string }>("POST", "/webhooks", input),
  setWebhookEndpointEnabled: (endpointId, enabled) => requestJson<WebhookEndpoint>("PUT", `${endpointPath(endpointId)}/enabled`, { enabled }),
  updateWebhookEndpoint: (endpointId, input) => requestJson<WebhookEndpoint>("PUT", endpointPath(endpointId), input),
  rollWebhookSecret: (endpointId) => requestJson<{ endpoint: WebhookEndpoint; secret: string }>("POST", `${endpointPath(endpointId)}/secret`),
  sendWebhookTestEvent: (endpointId) => requestJson<WebhookDelivery>("POST", `${endpointPath(endpointId)}/test`),
  listWebhookDeliveries: (endpointId) => requestJson<WebhookDelivery[]>("GET", `${endpointPath(endpointId)}/deliveries`),
  resendWebhookDelivery: (deliveryId) => requestJson<WebhookDelivery>("POST", `/webhooks/deliveries/${encodeURIComponent(deliveryId)}/resend`),
};
