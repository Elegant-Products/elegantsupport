import { and, asc, eq, isNull } from "drizzle-orm";
import { OWNER_ROLE_ID } from "../../shared/roles";
import type { Id, SiteWorkspace } from "../../shared/types";
import { findMemberships } from "../auth/memberships";
import { moveSession, type SessionAccount } from "../auth/sessions";
import type { Db } from "../db/client";
import { agents, users, workspaces } from "../db/schema";
import { selectWorkspaceByEmbedKey } from "./widget-access";
import { hasPermission } from "./workspace";

/**
 * /connect-store: the WordPress plugin's Connect FluentCart button. The store belongs in the
 * workspace the website's chat widget came from, so the session moves there, or the person
 * learns who to ask. The widget's key is printed on every page of the website, so the
 * workspace and its owners are named only to someone who is, or was, in it.
 */

const UNKNOWN: SiteWorkspace = { access: "unknown", workspaceName: "", ownerNames: [], switched: false };

async function findOwnerNames(db: Db, workspaceId: Id): Promise<string[]> {
  const rows = await db
    .select({ name: users.name })
    .from(agents)
    .innerJoin(users, eq(users.id, agents.userId))
    .where(and(eq(agents.workspaceId, workspaceId), eq(agents.roleId, OWNER_ROLE_ID), eq(agents.status, "active"), isNull(agents.trashedAt)))
    .orderBy(asc(agents.createdAt));
  return rows.map((row) => row.name);
}

/** The workspace's name when the person is in its Trash, or null. */
async function findWorkspaceRemovedFrom(db: Db, userId: Id, workspaceId: Id): Promise<string | null> {
  const row = await db
    .select({ workspaceName: workspaces.name, status: agents.status, trashedAt: agents.trashedAt })
    .from(agents)
    .innerJoin(workspaces, eq(workspaces.id, agents.workspaceId))
    .where(and(eq(agents.workspaceId, workspaceId), eq(agents.userId, userId)))
    .get();
  // An invitation taken back before it was accepted never gave access.
  if (!row || row.status !== "active" || row.trashedAt === null) {
    return null;
  }
  return row.workspaceName;
}

export async function openSiteWorkspace(db: Db, account: SessionAccount, sessionToken: string, embedKey: string): Promise<SiteWorkspace> {
  const found = await selectWorkspaceByEmbedKey(db, embedKey);
  const workspaceId = found[0]?.workspaceId;
  if (workspaceId === undefined) {
    return UNKNOWN;
  }

  const memberships = await findMemberships(db, account.userId);
  const membership = memberships.find((candidate) => candidate.workspace.id === workspaceId);
  if (!membership) {
    const workspaceName = await findWorkspaceRemovedFrom(db, account.userId, workspaceId);
    if (workspaceName === null) {
      return UNKNOWN;
    }
    return { access: "removed", workspaceName, ownerNames: await findOwnerNames(db, workspaceId), switched: false };
  }

  const workspaceName = membership.workspace.name;
  if (!hasPermission(membership, "manageSettings")) {
    return { access: "noPermission", workspaceName, ownerNames: await findOwnerNames(db, workspaceId), switched: false };
  }
  const switched = account.workspaceId !== workspaceId;
  if (switched) {
    await moveSession(db, sessionToken, workspaceId);
  }
  return { access: "opened", workspaceName, ownerNames: [], switched };
}
