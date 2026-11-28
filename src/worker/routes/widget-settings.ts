import { Hono } from "hono";
import { z } from "zod";
import type { WidgetSettingsInput } from "../../shared/types";
import { isWebsiteHostname, WIDGET_LAUNCHER_LABEL_MAX_LENGTH, WIDGET_WELCOME_MAX_LENGTH } from "../../shared/widget";
import { requirePermission } from "../auth/middleware";
import { readWidgetSettings, saveWidgetSettings, withScriptUrl } from "../domain/widget-settings";
import type { AppEnv } from "../env";
import { appOrigin } from "../lib/app-url";
import { jsonBody } from "../lib/validation";

/** Settings → Website widget: every member reads it (the inbox shows what the widget offers); saving needs manageSettings. */
export const widgetSettingsRoutes = new Hono<AppEnv>();

const fieldRule = z.enum(["required", "optional", "hidden"]);

const widgetSettingsSchema = z.object({
  enabled: z.boolean(),
  allowedDomains: z.array(z.string().trim().toLowerCase().refine(isWebsiteHostname, "enter a website address like elegantproducts.ai")),
  position: z.enum(["left", "right"]),
  launcherLabel: z.string().trim().max(WIDGET_LAUNCHER_LABEL_MAX_LENGTH),
  welcomeMessage: z.string().trim().max(WIDGET_WELCOME_MAX_LENGTH),
  articleSuggestions: z.boolean(),
  aiAnswers: z.boolean(),
  nameField: fieldRule,
  subjectField: fieldRule,
  attachments: z.boolean(),
  spamProtection: z.boolean(),
  liveChat: z.boolean(),
  aiFirstResponder: z.boolean(),
  chatEmail: z.enum(["required", "optional"]),
}) satisfies z.ZodType<WidgetSettingsInput>;

widgetSettingsRoutes.get("/settings/widget", async (context) => {
  const settings = await readWidgetSettings(context.var.db, context.var.member.workspace.id, new Date());
  return context.json(withScriptUrl(settings, appOrigin(context.env)));
});

widgetSettingsRoutes.put("/settings/widget", requirePermission("manageSettings"), jsonBody(widgetSettingsSchema), async (context) => {
  const input = context.req.valid("json");
  const settings = await saveWidgetSettings(context.var.db, context.var.member.workspace.id, input, new Date());
  return context.json(withScriptUrl(settings, appOrigin(context.env)));
});
