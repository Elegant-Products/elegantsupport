import { and, eq, isNull, lt, or } from "drizzle-orm";
import type { Id } from "../../shared/types";
import type { Db } from "../db/client";
import { inOpenWorkspace } from "../db/open-workspaces";
import { agents, mcpConnections, roles, users, workspaces } from "../db/schema";
import { toRole, toWorkspace } from "../domain/workspace";
import type { SignedInMember } from "../env";
import { isoTime } from "../lib/time";

/**
 * An app connected over OAuth acts as the agent who allowed it, in that agent's
 * workspace, with their role: the same rule as an API key (api-key-auth.ts). The grant
 * names its connection; the connection's row is read on every MCP call, so a
 * disconnected app, or one whose agent left or went to Trash, is refused at once.
 */

/** How often a connection's "Last used" is written: at most once a minute, like API keys. */
const LAST_USED_EVERY_MS = 60_000;

/** Who the connection acts as, or null when it was disconnected or its agent is no longer an active member. */
export async function findMcpConnectionMember(db: Db, connectionId: Id, now: Date): Promise<SignedInMember | null> {
  const [row] = await db
    .select({ connection: mcpConnections, agent: agents, user: users, workspace: workspaces, role: roles })
    .from(mcpConnections)
    .innerJoin(agents, and(eq(agents.id, mcpConnections.agentId), eq(agents.workspaceId, mcpConnections.workspaceId)))
    .innerJoin(users, eq(users.id, agents.userId))
    .innerJoin(workspaces, eq(workspaces.id, mcpConnections.workspaceId))
    .innerJoin(roles, and(eq(roles.workspaceId, agents.workspaceId), eq(roles.id, agents.roleId)))
    .where(and(eq(mcpConnections.id, connectionId), eq(agents.status, "active"), isNull(agents.trashedAt), inOpenWorkspace(mcpConnections.workspaceId)))
    .limit(1);
  if (!row) {
    return null;
  }
  const staleBefore = isoTime(new Date(now.getTime() - LAST_USED_EVERY_MS));
  await db
    .update(mcpConnections)
    .set({ lastUsedAt: isoTime(now) })
    .where(and(eq(mcpConnections.id, row.connection.id), or(isNull(mcpConnections.lastUsedAt), lt(mcpConnections.lastUsedAt, staleBefore))));
  return {
    agent: { id: row.agent.id, userId: row.user.id, name: row.user.name, email: row.user.email },
    workspace: toWorkspace(row.workspace),
    role: toRole(row.role),
  };
}
