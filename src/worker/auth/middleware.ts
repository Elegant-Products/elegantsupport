import type { Context } from "hono";
import { createMiddleware } from "hono/factory";
import type { Permission } from "../../shared/types";
import { hasPermission } from "../domain/workspace";
import type { AppEnv } from "../env";
import { forbidden, RequestError } from "../lib/errors";
import { findApiKeyMember } from "./api-key-auth";
import { readBearerToken } from "./tokens";
import { isWriteRequest, runMemberGuards } from "./member-guards";
import { readSessionToken } from "./session-cookie";
import { findSignedInMember } from "./sessions";

/** The host's guards, for the member requireMember just put on the context. */
async function guardRequest(context: Context<AppEnv>): Promise<void> {
  const request = { isWrite: isWriteRequest(context.req.method, context.req.path), path: context.req.path };
  await runMemberGuards(context.var.db, context.var.member, request);
}

/**
 * The door to every signed-in route: the session cookie, or an API key in an
 * `Authorization: Bearer` header, must belong to an active agent of its workspace.
 * Puts { agent, workspace, role } on the context as `member`; every domain call then
 * takes member.workspace.id, so one workspace can never read another's rows.
 * Then any guard a host registered (extensions.ts) may still refuse the request.
 */
export const requireMember = createMiddleware<AppEnv>(async (context, next) => {
  const apiKey = readBearerToken(context);
  if (apiKey !== null) {
    const keyMember = await findApiKeyMember(context.var.db, apiKey, new Date());
    if (!keyMember) {
      throw new RequestError(401, "That API key doesn't work. It may have been revoked; create a new one in Settings → API and MCP.");
    }
    context.set("member", keyMember);
    context.set("signedInWith", "apiKey");
    await guardRequest(context);
    await next();
    return;
  }
  const token = readSessionToken(context);
  const member = token ? await findSignedInMember(context.var.db, token, new Date()) : null;
  if (!member) {
    throw new RequestError(401, "You're signed out. Sign in again to carry on.");
  }
  context.set("member", member);
  context.set("signedInWith", "session");
  await guardRequest(context);
  await next();
});

/** For a route only the dashboard may use, not an API key. Runs after requireMember. */
export const requireSession = createMiddleware<AppEnv>(async (context, next) => {
  if (context.var.signedInWith !== "session") {
    throw new RequestError(403, "API keys can't do this. Sign in to the dashboard instead.");
  }
  await next();
});

/** For a route only some roles may use. Runs after requireMember. */
export function requirePermission(permission: Permission) {
  return createMiddleware<AppEnv>(async (context, next) => {
    if (!hasPermission(context.var.member, permission)) {
      throw forbidden();
    }
    await next();
  });
}
