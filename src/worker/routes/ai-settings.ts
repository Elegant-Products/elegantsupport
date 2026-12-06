import { Hono } from "hono";
import { z } from "zod";
import type { AiSettingsInput } from "../../shared/types";
import { requirePermission } from "../auth/middleware";
import { getAiSettings, saveAiSettings } from "../domain/ai-settings";
import type { AppEnv } from "../env";
import { jsonBody } from "../lib/validation";
import { AI_DAILY_CALL_LIMIT_MAX } from "../../shared/ai";

/** Settings → AI teammate: every member reads it (without the key); saving needs manageSettings. */
export const aiSettingsRoutes = new Hono<AppEnv>();

const API_KEY_MAX_LENGTH = 500;

const aiSettingsSchema = z.object({
  enabled: z.boolean(),
  provider: z.enum(["openai", "anthropic"]),
  model: z.string().trim().min(1).max(100),
  mode: z.enum(["draft_only", "resolve_simple"]),
  useKnowledgeBase: z.boolean(),
  handoffMessage: z.string().trim().max(500),
  dailyCallLimit: z.number().int().min(1).max(AI_DAILY_CALL_LIMIT_MAX),
  apiKey: z.string().trim().min(1).max(API_KEY_MAX_LENGTH).optional(),
  removeApiKey: z.boolean(),
}) satisfies z.ZodType<AiSettingsInput>;

aiSettingsRoutes.get("/settings/ai", async (context) => {
  return context.json(await getAiSettings(context.var.db, context.var.member.workspace.id));
});

aiSettingsRoutes.put("/settings/ai", requirePermission("manageSettings"), jsonBody(aiSettingsSchema), async (context) => {
  const input = context.req.valid("json");
  const settings = await saveAiSettings(context.var.db, context.env.SETTINGS_ENCRYPTION_KEY, context.var.member.workspace.id, input, new Date());
  return context.json(settings);
});
