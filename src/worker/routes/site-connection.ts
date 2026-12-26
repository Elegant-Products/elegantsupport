import { Hono } from "hono";
import { z } from "zod";
import { requireSession } from "../auth/middleware";
import { allowSiteConnection, readSiteConnection } from "../domain/site-connection";
import type { AppEnv } from "../env";
import { jsonBody, queryParams } from "../lib/validation";

/** The /connect-site page: which site is asking, and Allow. Signed-in people only; an API key can't connect a site. */
export const siteConnectionRoutes = new Hono<AppEnv>();

const returnUrlSchema = z.string().min(1).max(2000);
const readSchema = z.object({ returnUrl: returnUrlSchema });
const allowSchema = z.object({ returnUrl: returnUrlSchema, workspaceId: z.string().min(1).max(256) });

siteConnectionRoutes.get("/site-connection", requireSession, queryParams(readSchema), async (context) => {
  const { returnUrl } = context.req.valid("query");
  return context.json(await readSiteConnection(context.var.db, context.var.member, returnUrl));
});

siteConnectionRoutes.post("/site-connection/allow", requireSession, jsonBody(allowSchema), async (context) => {
  const { returnUrl, workspaceId } = context.req.valid("json");
  return context.json(await allowSiteConnection(context.var.db, context.var.member, workspaceId, returnUrl, new Date()));
});
