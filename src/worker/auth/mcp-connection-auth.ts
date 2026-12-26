import { and, asc, eq, isNull, lt, or } from "drizzle-orm";
import type { Id } from "../../shared/types";
import type { Db } from "../db/client";
import { inOpenWorkspace } from "../db/open-workspaces";
import { agents, mcpConnectionWorkspaces, roles, users, workspaces } from "../db/schema";
import { toRole, toWorkspace } from "../domain/workspace";
import type { SignedInMember } from "../env";
import { isoTime } from "../lib/time";

/**
 * An app connected over OAuth acts as the person who allowed it, in the workspaces they
 * chose, with their role in each: the same rule as an API key (api-key-auth.ts). The
 * grant names its connection; the connection's workspaces are read on every MCP call, so
 * a disconnected app is refused at once, and a workspace the person left drops out at once.
 */

/** How often a connection's "Last used" is written: at most once a minute, like API keys. */
const LAST_USED_EVERY_MS = 60_000;

/** Who the connection may act as, one per workspace it reaches. Empty when it was disconnected or the person is active in none of them. */
export async function findMcpConnectionMembers(db: Db, connectionId: Id): Promise<SignedInMember[]> {
  const rows = await db
    .select({ agent: agents, user: users, workspace: workspaces, role: roles })
    .from(mcpConnectionWorkspaces)
    .innerJoin(agents, and(eq(agents.id, mcpConnectionWorkspaces.agentId), eq(agents.workspaceId, mcpConnectionWorkspaces.workspaceId)))
    .innerJoin(users, eq(users.id, agents.userId))
    .innerJoin(workspaces, eq(workspaces.id, mcpConnectionWorkspaces.workspaceId))
    .innerJoin(roles, and(eq(roles.workspaceId, agents.workspaceId), eq(roles.id, agents.roleId)))
    .where(
      and(
        eq(mcpConnectionWorkspaces.connectionId, connectionId),
        eq(agents.status, "active"),
        isNull(agents.trashedAt),
        inOpenWorkspace(mcpConnectionWorkspaces.workspaceId),
      ),
    )
    .orderBy(asc(agents.createdAt));
  const members: SignedInMember[] = [];
  for (const row of rows) {
    members.push({
      agent: { id: row.agent.id, userId: row.user.id, name: row.user.name, email: row.user.email },
      workspace: toWorkspace(row.workspace),
      role: toRole(row.role),
    });
  }
  return members;
}

/** Notes that the app used one of its workspaces, for "Last used" in that workspace's settings. */
export async function recordMcpConnectionUse(db: Db, connectionId: Id, workspaceId: Id, now: Date): Promise<void> {
  const staleBefore = isoTime(new Date(now.getTime() - LAST_USED_EVERY_MS));
  await db
    .update(mcpConnectionWorkspaces)
    .set({ lastUsedAt: isoTime(now) })
    .where(
      and(
        eq(mcpConnectionWorkspaces.connectionId, connectionId),
        eq(mcpConnectionWorkspaces.workspaceId, workspaceId),
        or(isNull(mcpConnectionWorkspaces.lastUsedAt), lt(mcpConnectionWorkspaces.lastUsedAt, staleBefore)),
      ),
    );
}
