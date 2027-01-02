import { Hono } from "hono";
import { z } from "zod";
import { requirePermission } from "../auth/middleware";
import { allowWidgetSite, readWidgetSettings, saveWidgetSettings, withScriptUrl } from "../domain/widget-settings";
import { listWidgetSites } from "../domain/widget-sites";
import type { AppEnv } from "../env";
import { appOrigin } from "../lib/app-url";
import { RequestError } from "../lib/errors";
import { widgetSettingsSchema } from "../lib/schemas";
import { isWebsiteHostname } from "../../shared/widget";
import { jsonBody } from "../lib/validation";

/** Settings → Website widget: every member reads it (the inbox shows what the widget offers); saving needs manageSettings, and changes only the fields sent. */
export const widgetSettingsRoutes = new Hono<AppEnv>();

widgetSettingsRoutes.get("/settings/widget", async (context) => {
  const settings = await readWidgetSettings(context.var.db, context.var.member.workspace.id, new Date());
  return context.json(withScriptUrl(settings, appOrigin(context.env)));
});

widgetSettingsRoutes.put("/settings/widget", requirePermission("manageSettings"), jsonBody(widgetSettingsSchema.partial()), async (context) => {
  const input = context.req.valid("json");
  const settings = await saveWidgetSettings(context.var.db, context.var.member.workspace.id, input, new Date());
  return context.json(withScriptUrl(settings, appOrigin(context.env)));
});

/** The websites the widget has loaded on, allowed or not. */
widgetSettingsRoutes.get("/settings/widget/sites", async (context) => {
  return context.json(await listWidgetSites(context.var.db, context.var.member.workspace.id, new Date()));
});

const allowSiteSchema = z.object({ hostname: z.string().trim().toLowerCase().max(253) });

/** Adds one website to the allowed ones, leaving every other setting as it is. */
widgetSettingsRoutes.post("/settings/widget/allowed-sites", requirePermission("manageSettings"), jsonBody(allowSiteSchema), async (context) => {
  const { hostname } = context.req.valid("json");
  if (!isWebsiteHostname(hostname)) {
    throw new RequestError(400, "Enter a website address like elegantproducts.ai.");
  }
  const settings = await allowWidgetSite(context.var.db, context.var.member.workspace.id, hostname, new Date());
  return context.json(withScriptUrl(settings, appOrigin(context.env)));
});
