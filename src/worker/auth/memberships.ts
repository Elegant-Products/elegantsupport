import { and, asc, eq, isNull } from "drizzle-orm";
import type { Id } from "../../shared/types";
import type { Db } from "../db/client";
import { inOpenWorkspace } from "../db/open-workspaces";
import { agents, roles, users, workspaces } from "../db/schema";
import { toRole, toWorkspace } from "../domain/workspace";
import type { SignedInMember } from "../env";

/**
 * Who a person is in each open workspace they are an active member of, oldest membership
 * first. For the pages where they choose a workspace other than the one they're in:
 * connecting an app (/connect) or a WordPress site (/connect-site).
 */
export async function findMemberships(db: Db, userId: Id): Promise<SignedInMember[]> {
  const rows = await db
    .select({ agent: agents, user: users, workspace: workspaces, role: roles })
    .from(agents)
    .innerJoin(users, eq(users.id, agents.userId))
    .innerJoin(workspaces, eq(workspaces.id, agents.workspaceId))
    .innerJoin(roles, and(eq(roles.workspaceId, agents.workspaceId), eq(roles.id, agents.roleId)))
    .where(and(eq(agents.userId, userId), eq(agents.status, "active"), isNull(agents.trashedAt), inOpenWorkspace(agents.workspaceId)))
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
