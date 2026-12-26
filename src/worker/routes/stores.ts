import { Hono } from "hono";
import { every } from "hono/combine";
import { z } from "zod";
import type { FluentCartSettingsInput, TicketLicenceRef } from "../../shared/types";
import { requirePermission, requireSession } from "../auth/middleware";
import {
  deleteFluentCartSettings,
  getFluentCartSettings,
  saveFluentCartSettings,
  saveLicenceActions,
  startFluentCartApproval,
  testFluentCartConnection,
} from "../domain/fluentcart-settings";
import { listCustomerPurchases } from "../domain/stores";
import { copyLicenceKey, extendLicence, listLicenceSites, removeLicenceSite, replaceLicenceKey } from "../domain/ticket-licences";
import type { AppEnv } from "../env";
import { notFound } from "../lib/errors";
import { jsonBody, queryParams } from "../lib/validation";

/**
 * Stores: a customer's purchases from every connected store (they go with the inbox,
 * so workTickets, like customers), the licences of a ticket's customer, and Settings → FluentCart (manageSettings).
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

// ---------- One licence of a ticket's customer ----------

const LICENCE_PATH = "/tickets/:ticketId/stores/:connector/licences/:licenceId";

const licenceParamsSchema = z.object({
  ticketId: z.string(),
  connector: z.enum(["fluentcart"]),
  licenceId: z.string(),
}) satisfies z.ZodType<TicketLicenceRef>;

/** The licence the address names. A store we don't know is a 404, like one that isn't connected. */
function licenceRef(params: Record<string, string>): TicketLicenceRef {
  const parsed = licenceParamsSchema.safeParse(params);
  if (!parsed.success) {
    throw notFound("store");
  }
  return parsed.data;
}

storeRoutes.get(`${LICENCE_PATH}/sites`, requirePermission("workTickets"), async (context) => {
  return context.json(await listLicenceSites(context.env, context.var.db, context.var.member, licenceRef(context.req.param())));
});

/** People only: an API key can't read a customer's key. A POST, because it writes on the ticket. */
storeRoutes.post(`${LICENCE_PATH}/copy-key`, requireSession, requirePermission("workTickets"), async (context) => {
  const key = await copyLicenceKey(context.env, context.var.db, context.var.member, licenceRef(context.req.param()), new Date());
  context.header("Cache-Control", "no-store");
  return context.json(key);
});

/** Changing a licence takes a person at the dashboard whose role allows both the ticket and the change. */
const canChangeLicences = every(requireSession, requirePermission("workTickets"), requirePermission("changeLicences"));

const removeSiteSchema = z.object({ siteId: z.string().min(1).max(50) });
const extendSchema = z.object({ expiresAt: z.iso.datetime() });

storeRoutes.post(`${LICENCE_PATH}/remove-site`, canChangeLicences, jsonBody(removeSiteSchema), async (context) => {
  const { siteId } = context.req.valid("json");
  await removeLicenceSite(context.env, context.var.db, context.var.member, licenceRef(context.req.param()), siteId, new Date());
  return context.body(null, 204);
});

storeRoutes.post(`${LICENCE_PATH}/extend`, canChangeLicences, jsonBody(extendSchema), async (context) => {
  const newExpiry = new Date(context.req.valid("json").expiresAt);
  await extendLicence(context.env, context.var.db, context.var.member, licenceRef(context.req.param()), newExpiry, new Date());
  return context.body(null, 204);
});

storeRoutes.post(`${LICENCE_PATH}/new-key`, canChangeLicences, async (context) => {
  await replaceLicenceKey(context.env, context.var.db, context.var.member, licenceRef(context.req.param()), new Date());
  return context.body(null, 204);
});

storeRoutes.get("/settings/fluentcart", canManageSettings, async (context) => {
  return context.json(await getFluentCartSettings(context.var.db, context.var.member.workspace.id));
});

storeRoutes.put("/settings/fluentcart", canManageSettings, jsonBody(fluentCartSettingsSchema), async (context) => {
  const input = context.req.valid("json");
  const settings = await saveFluentCartSettings(context.var.db, context.env.SETTINGS_ENCRYPTION_KEY, context.var.member.workspace.id, input, new Date());
  return context.json(settings);
});

storeRoutes.put("/settings/fluentcart/licence-actions", canManageSettings, jsonBody(z.object({ allowed: z.boolean() })), async (context) => {
  const { allowed } = context.req.valid("json");
  return context.json(await saveLicenceActions(context.var.db, context.var.member.workspace.id, allowed, new Date()));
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
