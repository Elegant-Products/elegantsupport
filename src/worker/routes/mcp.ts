import { Hono, type Context } from "hono";
import { z } from "zod";
import { requireSession } from "../auth/middleware";
import { disconnectFromWorkspace, listMcpConnections } from "../domain/mcp-connections";
import type { AppEnv } from "../env";
import { jsonBody, queryParams } from "../lib/validation";
import { allowConsent, denyConsent, readConsent, revokeConnectionGrant } from "../mcp/consent";
import { mcpServerUrl } from "../mcp/oauth";

/**
 * The dashboard's side of the MCP server: its address, the connected apps
 * (Settings → API and MCP), and the connect page's consent calls. All but the address
 * need a signed-in session: an API key can't connect an app or disconnect one. The MCP
 * server itself is /mcp, outside /api (mcp/oauth.ts).
 */
export const mcpRoutes = new Hono<AppEnv>();

const consentQuerySchema = z.object({ request: z.string().min(1).max(8192) });
const consentDecisionSchema = z.object({ handle: z.string().min(1).max(256) });
const consentAllowSchema = consentDecisionSchema.extend({ workspaceIds: z.array(z.string().min(1).max(256)).min(1).max(100) });

/** JSON with the consent cookies the library set, never cached. */
function jsonWithCookies(context: Context<AppEnv>, body: unknown, headers: Headers): Response {
  const response = context.json(body);
  for (const cookie of headers.getSetCookie()) {
    response.headers.append("Set-Cookie", cookie);
  }
  response.headers.set("Cache-Control", "no-store");
  return response;
}

mcpRoutes.get("/mcp/server-url", async (context) => {
  return context.json({ url: mcpServerUrl(context.env) });
});

mcpRoutes.get("/mcp/connections", requireSession, async (context) => {
  return context.json(await listMcpConnections(context.var.db, context.var.member));
});

mcpRoutes.delete("/mcp/connections/:connectionId", requireSession, async (context) => {
  const endedGrant = await disconnectFromWorkspace(context.var.db, context.var.member, context.req.param("connectionId"));
  if (endedGrant) {
    await revokeConnectionGrant(context.env, endedGrant);
  }
  return context.body(null, 204);
});

// ---------- The connect page ----------

mcpRoutes.get("/mcp/consent", requireSession, queryParams(consentQuerySchema), async (context) => {
  const { request } = context.req.valid("query");
  const consent = await readConsent(context.env, context.var.db, context.var.member, request);
  return jsonWithCookies(context, consent.result, consent.headers);
});

mcpRoutes.post("/mcp/consent/allow", requireSession, jsonBody(consentAllowSchema), async (context) => {
  const { handle, workspaceIds } = context.req.valid("json");
  const decision = await allowConsent(context.env, context.var.db, context.var.member, context.req.raw, handle, workspaceIds, new Date());
  return jsonWithCookies(context, decision.result, decision.headers);
});

mcpRoutes.post("/mcp/consent/deny", requireSession, jsonBody(consentDecisionSchema), async (context) => {
  const { handle } = context.req.valid("json");
  const decision = await denyConsent(context.env, context.req.raw, handle);
  return jsonWithCookies(context, decision.result, decision.headers);
});
