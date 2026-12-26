import { and, asc, desc, eq, isNull, notExists, type SQL } from "drizzle-orm";
import type { Id, McpConnection, McpConsentWorkspace } from "../../shared/types";
import { runTogether, type Db } from "../db/client";
import { inOpenWorkspace } from "../db/open-workspaces";
import { agents, mcpConnections, mcpConnectionWorkspaces, roles, users, workspaces } from "../db/schema";
import type { SignedInMember } from "../env";
import { notFound, RequestError } from "../lib/errors";
import { isoTime } from "../lib/time";
import { hasPermission, toRole } from "./workspace";

/**
 * Connected apps: Settings → API and MCP. A connection is one OAuth grant, made when a
 * person clicks Allow on the connect page (mcp/consent.ts), and it reaches the workspaces
 * they ticked there. Every MCP call reads those rows (auth/mcp-connection-auth.ts), so
 * deleting one takes the app out of that workspace at once.
 *
 * Settings shows and disconnects one workspace's side of a connection. Whoever can manage
 * settings sees everyone's in the workspace; anyone else, only their own.
 */

/** The connections this member may see in their workspace: all of them, or only their own. */
function visibleTo(member: SignedInMember): SQL | undefined {
  const inWorkspace = eq(mcpConnectionWorkspaces.workspaceId, member.workspace.id);
  if (hasPermission(member, "manageSettings")) {
    return inWorkspace;
  }
  return and(inWorkspace, eq(mcpConnectionWorkspaces.agentId, member.agent.id));
}

export async function listMcpConnections(db: Db, member: SignedInMember): Promise<McpConnection[]> {
  const rows = await db
    .select({ connection: mcpConnections, lastUsedAt: mcpConnectionWorkspaces.lastUsedAt, agentName: users.name })
    .from(mcpConnectionWorkspaces)
    .innerJoin(mcpConnections, eq(mcpConnections.id, mcpConnectionWorkspaces.connectionId))
    .innerJoin(users, eq(users.id, mcpConnections.userId))
    .where(visibleTo(member))
    .orderBy(desc(mcpConnections.connectedAt));
  const list: McpConnection[] = [];
  for (const row of rows) {
    list.push({
      id: row.connection.id,
      clientName: row.connection.clientName,
      agentName: row.agentName,
      connectedAt: row.connection.connectedAt,
      lastUsedAt: row.lastUsedAt,
    });
  }
  return list;
}

// ---------- Choosing the workspaces ----------

/** The person's agent in each open workspace they are an active member of, oldest membership first. */
async function activeMembershipsOf(db: Db, userId: Id) {
  return db
    .select({ agentId: agents.id, workspace: workspaces, role: roles })
    .from(agents)
    .innerJoin(workspaces, eq(workspaces.id, agents.workspaceId))
    .innerJoin(roles, and(eq(roles.workspaceId, agents.workspaceId), eq(roles.id, agents.roleId)))
    .where(and(eq(agents.userId, userId), eq(agents.status, "active"), isNull(agents.trashedAt), inOpenWorkspace(agents.workspaceId)))
    .orderBy(asc(agents.createdAt));
}

/** The workspaces the connect page offers for an app. The one the person is in, and any the app already reaches, start ticked. */
export async function listConsentWorkspaces(db: Db, member: SignedInMember, clientId: string): Promise<McpConsentWorkspace[]> {
  const reached = await db
    .select({ workspaceId: mcpConnectionWorkspaces.workspaceId })
    .from(mcpConnectionWorkspaces)
    .innerJoin(mcpConnections, eq(mcpConnections.id, mcpConnectionWorkspaces.connectionId))
    .where(and(eq(mcpConnections.userId, member.agent.userId), eq(mcpConnections.clientId, clientId)));
  const selectedIds = new Set([member.workspace.id]);
  for (const row of reached) {
    selectedIds.add(row.workspaceId);
  }

  const list: McpConsentWorkspace[] = [];
  for (const { workspace, role } of await activeMembershipsOf(db, member.agent.userId)) {
    list.push({ id: workspace.id, name: workspace.name, role: toRole(role), selected: selectedIds.has(workspace.id) });
  }
  return list;
}

/** A workspace a connection is to reach, and the person's agent there. */
export interface ConnectionWorkspace {
  workspaceId: Id;
  agentId: Id;
}

/** The ticked workspaces, each checked to be one the person can open now. Refuses them all if any isn't. */
export async function chosenWorkspaces(db: Db, userId: Id, workspaceIds: Id[]): Promise<ConnectionWorkspace[]> {
  const agentIdByWorkspace = new Map<Id, Id>();
  for (const { workspace, agentId } of await activeMembershipsOf(db, userId)) {
    agentIdByWorkspace.set(workspace.id, agentId);
  }
  const chosen: ConnectionWorkspace[] = [];
  for (const workspaceId of new Set(workspaceIds)) {
    const agentId = agentIdByWorkspace.get(workspaceId);
    if (!agentId) {
      throw new RequestError(400, "You're no longer a member of one of those workspaces. Start connecting again from the app.");
    }
    chosen.push({ workspaceId, agentId });
  }
  return chosen;
}

// ---------- Saving and disconnecting ----------

export interface NewConnection {
  id: Id;
  userId: Id;
  clientId: string;
  clientName: string;
  workspaces: ConnectionWorkspace[];
}

/** The OAuth grant behind a connection: which connection it names, and the id it is stored under. */
export interface ConnectionGrant {
  connectionId: Id;
  ownerId: Id;
}

/**
 * Records an app the person just allowed. It replaces their earlier connection for the
 * same app, whichever workspaces that reached. Returns the replaced connections' grants,
 * so the caller can revoke them.
 */
export async function saveMcpConnection(db: Db, connection: NewConnection, now: Date): Promise<ConnectionGrant[]> {
  const sameApp = and(eq(mcpConnections.userId, connection.userId), eq(mcpConnections.clientId, connection.clientId));
  const replaced = await db.select({ connectionId: mcpConnections.id, ownerId: mcpConnections.grantOwnerId }).from(mcpConnections).where(sameApp);
  const statements = [
    db.delete(mcpConnections).where(sameApp),
    db.insert(mcpConnections).values({
      id: connection.id,
      userId: connection.userId,
      grantOwnerId: connection.userId,
      clientId: connection.clientId,
      clientName: connection.clientName,
      connectedAt: isoTime(now),
    }),
  ];
  const reach = connection.workspaces.map((workspace) => db.insert(mcpConnectionWorkspaces).values({ connectionId: connection.id, ...workspace }));
  await runTogether(db, [...statements, ...reach]);
  return replaced;
}

/**
 * Takes an app out of the member's workspace. It keeps its other workspaces; when this was
 * its last one the connection ends, and its grant is returned for the caller to revoke.
 */
export async function disconnectFromWorkspace(db: Db, member: SignedInMember, connectionId: Id): Promise<ConnectionGrant | null> {
  const [removed] = await db
    .delete(mcpConnectionWorkspaces)
    .where(and(visibleTo(member), eq(mcpConnectionWorkspaces.connectionId, connectionId)))
    .returning({ connectionId: mcpConnectionWorkspaces.connectionId });
  if (!removed) {
    throw notFound("connection");
  }
  const workspacesLeft = db.select().from(mcpConnectionWorkspaces).where(eq(mcpConnectionWorkspaces.connectionId, connectionId));
  const [ended] = await db
    .delete(mcpConnections)
    .where(and(eq(mcpConnections.id, connectionId), notExists(workspacesLeft)))
    .returning({ connectionId: mcpConnections.id, ownerId: mcpConnections.grantOwnerId });
  return ended ?? null;
}
