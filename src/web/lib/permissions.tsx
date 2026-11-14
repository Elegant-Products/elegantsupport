import type { ReactNode } from "react";
import { Navigate } from "react-router";
import type { Permission, TrashKind } from "../../shared/types";
import { useCurrentAgent, useRoles } from "../api/queries";
import { getSettingsSections, getTrashKind, getTrashKinds, type SettingsSection, type TrashKindDisplay } from "../extensions";

/**
 * What the signed-in agent's role lets them do. The Worker enforces every
 * permission; the dashboard reads them only to hide what would fail.
 * Null until the agent and the roles have loaded.
 */
export function useMyPermissions(): ReadonlySet<Permission> | null {
  const agent = useCurrentAgent();
  const roles = useRoles();
  if (!agent.data || !roles.data) {
    return null;
  }
  const permissions = new Set<Permission>();
  const role = roles.data.find((candidate) => candidate.id === agent.data.roleId);
  if (!role) {
    return permissions;
  }
  for (const permission of role.permissions) {
    permissions.add(permission);
  }
  return permissions;
}

/** Whether this set holds the permission. Something with no permission is open to everyone; nothing gated is allowed before the permissions load. */
function holds(permissions: ReadonlySet<Permission> | null, permission: Permission | undefined): boolean {
  if (!permission) {
    return true;
  }
  if (!permissions) {
    return false;
  }
  return permissions.has(permission);
}

/** Whether the signed-in agent may do this. Gated controls stay hidden until the permissions have loaded. */
export function useCan(permission: Permission | undefined): boolean {
  return holds(useMyPermissions(), permission);
}

/** Whether the signed-in agent may move this kind of record to Trash, restore it and delete it forever. */
export function useCanTrash(kind: TrashKind): boolean {
  return useCan(getTrashKind(kind)?.permission);
}

/** The items whose permission the agent holds, in their order: nav items, Settings sections, Trash tabs. */
export function allowedItems<Item extends { permission?: Permission }>(items: Item[], permissions: ReadonlySet<Permission> | null): Item[] {
  const allowed: Item[] = [];
  for (const item of items) {
    if (holds(permissions, item.permission)) {
      allowed.push(item);
    }
  }
  return allowed;
}

/** The Settings sections the agent can open. */
export function useAllowedSettingsSections(): SettingsSection[] {
  return allowedItems(getSettingsSections(), useMyPermissions());
}

/** The Trash tabs the agent can open. */
export function useAllowedTrashKinds(): TrashKindDisplay[] {
  return allowedItems(getTrashKinds(), useMyPermissions());
}

/**
 * A page only some roles can open. Until the permissions load it shows nothing;
 * without the permission it goes to `otherwise`, so nobody lands on a page of 403s.
 */
export function PermissionGate({ permission, otherwise, children }: { permission: Permission | undefined; otherwise: string; children: ReactNode }) {
  const permissions = useMyPermissions();
  if (!permission) {
    return children;
  }
  if (!permissions) {
    return null;
  }
  if (!permissions.has(permission)) {
    return <Navigate to={otherwise} replace />;
  }
  return children;
}
