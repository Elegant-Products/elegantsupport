import { and, eq, isNull } from "drizzle-orm";
import { BUILT_IN_ROLES, OWNER_ROLE_ID } from "../../shared/roles";
import type { BuiltInRoleId, Id, Permission, Role, Workspace, WorkspacePatch } from "../../shared/types";
import { builtInRolePermissions, isOwnerOnlyPermission, knownPermissions } from "../auth/permissions";
import type { Db } from "../db/client";
import { roles, workspaces } from "../db/schema";
import type { SignedInMember } from "../env";
import { notFound, RequestError } from "../lib/errors";

/** The workspace and its roles as the API returns them, and what a role allows. */

type WorkspaceRow = typeof workspaces.$inferSelect;
type RoleRow = typeof roles.$inferSelect;

export function toWorkspace(row: WorkspaceRow): Workspace {
  return {
    id: row.id,
    name: row.name,
    defaultLanguage: row.defaultLanguage,
    timezone: row.timezone,
    brandColor: row.brandColor,
    logoUrl: row.logoUrl,
  };
}

function isBuiltInRoleId(roleId: string): roleId is BuiltInRoleId {
  return BUILT_IN_ROLES.some((role) => role.id === roleId);
}

/** Built-in roles take their permissions from the server's registry; custom roles keep the known ones they were saved with. */
function permissionsOf(row: RoleRow): Permission[] {
  if (row.builtIn && isBuiltInRoleId(row.id)) {
    return builtInRolePermissions(row.id);
  }
  return knownPermissions(row.permissions);
}

/** The workspace by its id, or a 404. */
export async function getWorkspaceById(db: Db, workspaceId: Id): Promise<Workspace> {
  const row = await db.query.workspaces.findFirst({ where: eq(workspaces.id, workspaceId) });
  if (!row) {
    throw notFound("workspace");
  }
  return toWorkspace(row);
}

export function toRole(row: RoleRow): Role {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    permissions: permissionsOf(row),
    builtIn: row.builtIn,
    trashedAt: row.trashedAt,
  };
}

/** One role per person, so what they may do is exactly their role's permissions. */
export function hasPermission(member: SignedInMember, permission: Permission): boolean {
  return member.role.permissions.includes(permission);
}

/**
 * Nobody gives someone more access than their own: the role may hold no permission the
 * giver's role lacks, and a permission only the Owner has (isOwnerOnlyPermission) only
 * the Owner gives.
 */
export function checkCanGiveRole(member: SignedInMember, role: Role): void {
  const giverIsOwner = member.role.id === OWNER_ROLE_ID;
  for (const permission of role.permissions) {
    if (isOwnerOnlyPermission(permission) && !giverIsOwner) {
      throw new RequestError(403, `Only the workspace owner can give someone the ${role.name} role.`);
    }
    if (!hasPermission(member, permission)) {
      throw new RequestError(403, `You can't give someone the ${role.name} role: it allows more than your own role does.`);
    }
  }
}

/** Saves the fields the patch has; the rest stay as they are. The route has checked each value. */
export async function updateWorkspace(db: Db, member: SignedInMember, patch: WorkspacePatch): Promise<Workspace> {
  const [row] = await db.update(workspaces).set(patch).where(eq(workspaces.id, member.workspace.id)).returning();
  return toWorkspace(row);
}

/** Owner, Admin and Agent first, in that order, then custom roles by name. */
function roleOrder(role: Role): string {
  const builtInPosition = BUILT_IN_ROLES.findIndex((builtIn) => builtIn.id === role.id);
  if (role.builtIn && builtInPosition >= 0) {
    return `0${builtInPosition}`;
  }
  return `1${role.name.toLowerCase()}`;
}

/** Every role not in Trash. */
export async function listRoles(db: Db, workspaceId: Id): Promise<Role[]> {
  const rows = await db
    .select()
    .from(roles)
    .where(and(eq(roles.workspaceId, workspaceId), isNull(roles.trashedAt)));
  const list = rows.map(toRole);
  return list.sort((a, b) => roleOrder(a).localeCompare(roleOrder(b)));
}

/** A role someone can be given: in this workspace and not in Trash. */
export async function findActiveRole(db: Db, workspaceId: string, roleId: string): Promise<Role> {
  const row = await db.query.roles.findFirst({ where: and(eq(roles.workspaceId, workspaceId), eq(roles.id, roleId), isNull(roles.trashedAt)) });
  if (!row) {
    throw notFound("role");
  }
  return toRole(row);
}
