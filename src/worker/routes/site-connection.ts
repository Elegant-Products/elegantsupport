import { Hono } from "hono";
import { z } from "zod";
import { requireSession } from "../auth/middleware";
import { readSessionToken } from "../auth/session-cookie";
import { findSessionAccount } from "../auth/sessions";
import { allowSiteConnection, readSiteConnection } from "../domain/site-connection";
import { openSiteWorkspace } from "../domain/site-workspace";
import type { AppEnv } from "../env";
import { RequestError } from "../lib/errors";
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

/**
 * The /connect-store page: move to the website's workspace, or learn who to ask. It comes before
 * the membership check and reads the session itself, because someone removed from the workspace
 * their session is in should learn that here instead of being asked to sign in.
 */
export const siteWorkspaceRoutes = new Hono<AppEnv>();

const openSchema = z.object({ workspaceKey: z.string().min(1).max(100) });

siteWorkspaceRoutes.post("/site-connection/open-workspace", jsonBody(openSchema), async (context) => {
  const db = context.var.db;
  const token = readSessionToken(context);
  const account = token ? await findSessionAccount(db, token, new Date()) : null;
  if (!token || !account) {
    throw new RequestError(401, "You're signed out. Sign in again to carry on.");
  }
  return context.json(await openSiteWorkspace(db, account, token, context.req.valid("json").workspaceKey));
});
