import type { ApiClient } from "../client";
import { notBuilt } from "./not-built";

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
  listApiKeys: () => notBuilt("listApiKeys"),
  createApiKey: () => notBuilt("createApiKey"),
  revokeApiKey: () => notBuilt("revokeApiKey"),
  getMcpServerUrl: () => notBuilt("getMcpServerUrl"),
  listMcpConnections: () => notBuilt("listMcpConnections"),
  revokeMcpConnection: () => notBuilt("revokeMcpConnection"),
  listWebhookEndpoints: () => notBuilt("listWebhookEndpoints"),
  createWebhookEndpoint: () => notBuilt("createWebhookEndpoint"),
  setWebhookEndpointEnabled: () => notBuilt("setWebhookEndpointEnabled"),
  updateWebhookEndpoint: () => notBuilt("updateWebhookEndpoint"),
  rollWebhookSecret: () => notBuilt("rollWebhookSecret"),
  sendWebhookTestEvent: () => notBuilt("sendWebhookTestEvent"),
  listWebhookDeliveries: () => notBuilt("listWebhookDeliveries"),
  resendWebhookDelivery: () => notBuilt("resendWebhookDelivery"),
};
