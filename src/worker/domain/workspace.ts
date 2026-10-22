import type { Permission, Role, Workspace } from "../../shared/types";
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

export function toRole(row: RoleRow): Role {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    permissions: row.permissions,
    builtIn: row.builtIn,
    trashedAt: row.trashedAt,
  };
}

/** One role per person, so what they may do is exactly their role's permissions. */
export function hasPermission(member: SignedInMember, permission: Permission): boolean {
  return member.role.permissions.includes(permission);
}
