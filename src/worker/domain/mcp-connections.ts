import { and, desc, eq, type SQL } from "drizzle-orm";
import type { Id, McpConnection } from "../../shared/types";
import { runTogether, type Db } from "../db/client";
import { agents, mcpConnections, users } from "../db/schema";
import type { SignedInMember } from "../env";
import { notFound } from "../lib/errors";
import { isoTime } from "../lib/time";
import { hasPermission } from "./workspace";

/**
 * Connected apps: Settings → API and MCP. Each row is one OAuth grant, made when an
 * agent clicks Allow on the connect page (mcp/oauth.ts). The grant names its row, and
 * every MCP call reads the row (auth/mcp-connection-auth.ts), so deleting it disconnects
 * the app at once.
 *
 * Whoever can manage settings sees and disconnects every connection in the workspace;
 * anyone else, only their own.
 */

/** The connections this member may see: all of them, or only their own. */
function visibleTo(member: SignedInMember): SQL | undefined {
  const inWorkspace = eq(mcpConnections.workspaceId, member.workspace.id);
  if (hasPermission(member, "manageSettings")) {
    return inWorkspace;
  }
  return and(inWorkspace, eq(mcpConnections.agentId, member.agent.id));
}

export async function listMcpConnections(db: Db, member: SignedInMember): Promise<McpConnection[]> {
  const rows = await db
    .select({ connection: mcpConnections, agentName: users.name })
    .from(mcpConnections)
    .innerJoin(agents, eq(agents.id, mcpConnections.agentId))
    .innerJoin(users, eq(users.id, agents.userId))
    .where(visibleTo(member))
    .orderBy(desc(mcpConnections.connectedAt));
  const list: McpConnection[] = [];
  for (const row of rows) {
    list.push({
      id: row.connection.id,
      clientName: row.connection.clientName,
      agentName: row.agentName,
      connectedAt: row.connection.connectedAt,
      lastUsedAt: row.connection.lastUsedAt,
    });
  }
  return list;
}

export interface NewConnection {
  id: Id;
  clientId: string;
  clientName: string;
}

/**
 * Records an app the member just allowed. Allowing the same app again replaced its
 * earlier grant, so its earlier row goes too.
 */
export async function saveMcpConnection(db: Db, member: SignedInMember, connection: NewConnection, now: Date): Promise<void> {
  const sameApp = and(
    eq(mcpConnections.workspaceId, member.workspace.id),
    eq(mcpConnections.agentId, member.agent.id),
    eq(mcpConnections.clientId, connection.clientId),
  );
  await runTogether(db, [
    db.delete(mcpConnections).where(sameApp),
    db.insert(mcpConnections).values({
      id: connection.id,
      workspaceId: member.workspace.id,
      agentId: member.agent.id,
      clientId: connection.clientId,
      clientName: connection.clientName,
      connectedAt: isoTime(now),
      lastUsedAt: null,
    }),
  ]);
}

/** Disconnects an app. Returns the agent whose grant it was, so the caller can revoke that grant too. */
export async function deleteMcpConnection(db: Db, member: SignedInMember, connectionId: Id): Promise<{ agentId: Id }> {
  const [deleted] = await db
    .delete(mcpConnections)
    .where(and(visibleTo(member), eq(mcpConnections.id, connectionId)))
    .returning({ agentId: mcpConnections.agentId });
  if (!deleted) {
    throw notFound("connection");
  }
  return deleted;
}
