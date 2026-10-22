import { Hono } from "hono";
import { z } from "zod";
import { WEBHOOK_EVENTS } from "../../shared/webhooks";
import { requirePermission } from "../auth/middleware";
import {
  createWebhookEndpoint,
  listWebhookDeliveries,
  listWebhookEndpoints,
  resendWebhookDelivery,
  rollWebhookSecret,
  sendWebhookTestEvent,
  setWebhookEndpointEnabled,
  updateWebhookEndpoint,
} from "../domain/webhooks";
import type { AppEnv } from "../env";
import { jsonBody } from "../lib/validation";

/** Webhook endpoints, their delivery logs, test events and resends. All of it needs Manage settings. */
export const webhookRoutes = new Hono<AppEnv>();

webhookRoutes.use("/webhooks/*", requirePermission("manageSettings"));
webhookRoutes.use("/webhooks", requirePermission("manageSettings"));

const eventSchema = z.enum(WEBHOOK_EVENTS);
const endpointSchema = z.object({ url: z.string(), events: z.array(eventSchema) });
const enabledSchema = z.object({ enabled: z.boolean() });

webhookRoutes.get("/webhooks", async (context) => {
  return context.json(await listWebhookEndpoints(context.var.db, context.var.member.workspace.id));
});

webhookRoutes.post("/webhooks", jsonBody(endpointSchema), async (context) => {
  return context.json(await createWebhookEndpoint(context.var.db, context.var.member.workspace.id, context.req.valid("json"), new Date()));
});

webhookRoutes.put("/webhooks/:endpointId", jsonBody(endpointSchema), async (context) => {
  const endpointId = context.req.param("endpointId");
  return context.json(await updateWebhookEndpoint(context.var.db, context.var.member.workspace.id, endpointId, context.req.valid("json")));
});

webhookRoutes.put("/webhooks/:endpointId/enabled", jsonBody(enabledSchema), async (context) => {
  const endpointId = context.req.param("endpointId");
  const { enabled } = context.req.valid("json");
  return context.json(await setWebhookEndpointEnabled(context.var.db, context.var.member.workspace.id, endpointId, enabled));
});

webhookRoutes.post("/webhooks/:endpointId/secret", async (context) => {
  return context.json(await rollWebhookSecret(context.var.db, context.var.member.workspace.id, context.req.param("endpointId")));
});

webhookRoutes.post("/webhooks/:endpointId/test", async (context) => {
  return context.json(await sendWebhookTestEvent(context.var.db, context.var.member.workspace.id, context.req.param("endpointId"), new Date()));
});

webhookRoutes.get("/webhooks/:endpointId/deliveries", async (context) => {
  return context.json(await listWebhookDeliveries(context.var.db, context.var.member.workspace.id, context.req.param("endpointId")));
});

webhookRoutes.post("/webhooks/deliveries/:deliveryId/resend", async (context) => {
  return context.json(await resendWebhookDelivery(context.var.db, context.var.member.workspace.id, context.req.param("deliveryId")));
});
