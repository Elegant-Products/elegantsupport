import { BUILT_IN_ROLES } from "../../shared/roles";
import type { BuiltInRoleId, Permission, Role, Workspace } from "../../shared/types";
import { builtInRolePermissions, knownPermissions } from "../auth/permissions";
import type { roles, workspaces } from "../db/schema";
import type { SignedInMember } from "../env";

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
