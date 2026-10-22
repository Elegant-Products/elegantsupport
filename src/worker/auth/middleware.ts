import { createMiddleware } from "hono/factory";
import type { Permission } from "../../shared/types";
import { hasPermission } from "../domain/workspace";
import type { AppEnv } from "../env";
import { forbidden, RequestError } from "../lib/errors";
import { readSessionToken } from "./session-cookie";
import { findSignedInMember } from "./sessions";

/**
 * The door to every signed-in route: the session cookie must belong to an active
 * agent of the session's workspace. Puts { agent, workspace, role } on the context as
 * `member`; every domain call then takes member.workspace.id, so one workspace can
 * never read another's rows.
 */
export const requireMember = createMiddleware<AppEnv>(async (context, next) => {
  const token = readSessionToken(context);
  const member = token ? await findSignedInMember(context.var.db, token, new Date()) : null;
  if (!member) {
    throw new RequestError(401, "You're signed out. Sign in again to carry on.");
  }
  context.set("member", member);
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
