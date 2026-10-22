import { Hono } from "hono";
import { z } from "zod";
import { requirePermission, requireSession } from "../auth/middleware";
import { createApiKey, listApiKeys, revokeApiKey } from "../domain/api-keys";
import type { AppEnv } from "../env";
import { jsonBody } from "../lib/validation";

/**
 * API keys: Settings → API and MCP. They need Manage settings and a signed-in
 * session: a key can't list, create or revoke keys, so a leaked one can't make itself
 * a spare.
 */
export const apiKeyRoutes = new Hono<AppEnv>();

const canManageSettings = requirePermission("manageSettings");

apiKeyRoutes.get("/api-keys", requireSession, canManageSettings, async (context) => {
  return context.json(await listApiKeys(context.var.db, context.var.member.workspace.id));
});

apiKeyRoutes.post("/api-keys", requireSession, canManageSettings, jsonBody(z.object({ name: z.string() })), async (context) => {
  const { name } = context.req.valid("json");
  return context.json(await createApiKey(context.var.db, context.var.member, name, new Date()));
});

apiKeyRoutes.delete("/api-keys/:apiKeyId", requireSession, canManageSettings, async (context) => {
  await revokeApiKey(context.var.db, context.var.member.workspace.id, context.req.param("apiKeyId"));
  return context.body(null, 204);
});
