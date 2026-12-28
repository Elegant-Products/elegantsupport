import { Hono } from "hono";
import { requirePermission } from "../auth/middleware";
import { readWidgetSettings, saveWidgetSettings, withScriptUrl } from "../domain/widget-settings";
import type { AppEnv } from "../env";
import { appOrigin } from "../lib/app-url";
import { widgetSettingsSchema } from "../lib/schemas";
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
