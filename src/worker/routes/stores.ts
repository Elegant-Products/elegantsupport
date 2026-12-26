import { Hono } from "hono";
import { z } from "zod";
import type { FluentCartSettingsInput } from "../../shared/types";
import { requirePermission } from "../auth/middleware";
import {
  deleteFluentCartSettings,
  getFluentCartSettings,
  saveFluentCartSettings,
  startFluentCartApproval,
  testFluentCartConnection,
} from "../domain/fluentcart-settings";
import { listCustomerPurchases } from "../domain/stores";
import type { AppEnv } from "../env";
import { jsonBody, queryParams } from "../lib/validation";

/**
 * Stores: a customer's purchases from every connected store (they go with the inbox,
 * so workTickets, like customers), and Settings → FluentCart (manageSettings).
 */
export const storeRoutes = new Hono<AppEnv>();

const canManageSettings = requirePermission("manageSettings");

const fluentCartSettingsSchema = z.object({
  storeUrl: z.string().trim().min(1).max(500),
  username: z.string().trim().min(1).max(200),
  applicationPassword: z.string().trim().min(1).max(200).optional(),
}) satisfies z.ZodType<FluentCartSettingsInput>;

const startApprovalSchema = fluentCartSettingsSchema.pick({ storeUrl: true });

const purchasesQuerySchema = z.object({ refresh: z.enum(["1"]).optional() });

storeRoutes.get("/customers/:customerId/purchases", requirePermission("workTickets"), queryParams(purchasesQuerySchema), async (context) => {
  const refresh = context.req.valid("query").refresh === "1";
  const customerId = context.req.param("customerId");
  const purchases = await listCustomerPurchases(context.var.db, context.env.SETTINGS_ENCRYPTION_KEY, context.var.member, customerId, refresh, new Date());
  return context.json(purchases);
});

storeRoutes.get("/settings/fluentcart", canManageSettings, async (context) => {
  return context.json(await getFluentCartSettings(context.var.db, context.var.member.workspace.id));
});

storeRoutes.put("/settings/fluentcart", canManageSettings, jsonBody(fluentCartSettingsSchema), async (context) => {
  const input = context.req.valid("json");
  const settings = await saveFluentCartSettings(context.var.db, context.env.SETTINGS_ENCRYPTION_KEY, context.var.member.workspace.id, input, new Date());
  return context.json(settings);
});

storeRoutes.post("/settings/fluentcart/start", canManageSettings, jsonBody(startApprovalSchema), async (context) => {
  return context.json(await startFluentCartApproval(context.req.valid("json").storeUrl));
});

storeRoutes.post("/settings/fluentcart/test", canManageSettings, async (context) => {
  return context.json(await testFluentCartConnection(context.var.db, context.env.SETTINGS_ENCRYPTION_KEY, context.var.member.workspace.id));
});

storeRoutes.delete("/settings/fluentcart", canManageSettings, async (context) => {
  await deleteFluentCartSettings(context.var.db, context.var.member.workspace.id);
  return context.body(null, 204);
});
