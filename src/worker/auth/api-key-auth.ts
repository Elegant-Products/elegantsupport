import { and, eq, isNull, lt, or } from "drizzle-orm";
import type { Context } from "hono";
import type { Db } from "../db/client";
import { agents, apiKeys, roles, users, workspaces } from "../db/schema";
import { toRole, toWorkspace } from "../domain/workspace";
import type { AppEnv, SignedInMember } from "../env";
import { isoTime } from "../lib/time";
import { hashToken } from "./tokens";

/**
 * The public REST API: the dashboard's own routes, called with an API key instead of
 * a session. `Authorization: Bearer es_live_…`. The key acts as the agent who created
 * it, in that key's workspace, with that agent's role: it can read and change what the
 * agent can in the dashboard, nothing more. D1 keeps only the key's SHA-256.
 */

/** How often a key's "Last used" is written: at most once a minute, not on every request. */
const LAST_USED_EVERY_MS = 60_000;

/** The key from an `Authorization: Bearer …` header, or null when the request has none. */
export function readApiKey(context: Context<AppEnv>): string | null {
  const header = context.req.header("Authorization");
  if (!header || !header.startsWith("Bearer ")) {
    return null;
  }
  return header.slice("Bearer ".length).trim();
}

/** Who a key acts as, or null when it's unknown (revoked) or its agent is no longer an active member. */
export async function findApiKeyMember(db: Db, key: string, now: Date): Promise<SignedInMember | null> {
  const [row] = await db
    .select({ apiKey: apiKeys, agent: agents, user: users, workspace: workspaces, role: roles })
    .from(apiKeys)
    .innerJoin(agents, and(eq(agents.id, apiKeys.agentId), eq(agents.workspaceId, apiKeys.workspaceId)))
    .innerJoin(users, eq(users.id, agents.userId))
    .innerJoin(workspaces, eq(workspaces.id, apiKeys.workspaceId))
    .innerJoin(roles, and(eq(roles.workspaceId, agents.workspaceId), eq(roles.id, agents.roleId)))
    .where(and(eq(apiKeys.secretHash, await hashToken(key)), eq(agents.status, "active"), isNull(agents.trashedAt)))
    .limit(1);
  if (!row) {
    return null;
  }
  const staleBefore = isoTime(new Date(now.getTime() - LAST_USED_EVERY_MS));
  await db
    .update(apiKeys)
    .set({ lastUsedAt: isoTime(now) })
    .where(and(eq(apiKeys.id, row.apiKey.id), or(isNull(apiKeys.lastUsedAt), lt(apiKeys.lastUsedAt, staleBefore))));
  return {
    agent: { id: row.agent.id, userId: row.user.id, name: row.user.name, email: row.user.email },
    workspace: toWorkspace(row.workspace),
    role: toRole(row.role),
  };
}
