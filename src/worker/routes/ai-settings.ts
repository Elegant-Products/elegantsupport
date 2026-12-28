import { Hono } from "hono";
import { requirePermission } from "../auth/middleware";
import { getAiSettings, saveAiSettings } from "../domain/ai-settings";
import type { AppEnv } from "../env";
import { aiSettingsSchema } from "../lib/schemas";
import { jsonBody } from "../lib/validation";

/** Settings → AI teammate: every member reads it (without the key); saving needs manageSettings. */
export const aiSettingsRoutes = new Hono<AppEnv>();

aiSettingsRoutes.get("/settings/ai", async (context) => {
  return context.json(await getAiSettings(context.env, context.var.db, context.var.member.workspace.id));
});

aiSettingsRoutes.put("/settings/ai", requirePermission("manageSettings"), jsonBody(aiSettingsSchema.partial()), async (context) => {
  const input = context.req.valid("json");
  const settings = await saveAiSettings(context.env, context.var.db, context.var.member.workspace.id, input, new Date());
  return context.json(settings);
});
