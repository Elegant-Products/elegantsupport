import { BUILT_IN_ROLES, OWNER_ROLE_ID } from "../../shared/roles";
import type { BuiltInRoleId, Permission } from "../../shared/types";

/**
 * Every permission this server knows: the open app's, plus any an extension (the
 * cloud Worker) registers when it loads. Roles only ever hold known permissions: a
 * stored permission nobody registered is left out when the role is read, so
 * hasPermission never grants it. Built-in roles get their permissions from here, not
 * from their row, so a permission an extension gives Owner reaches every workspace.
 */

export interface PermissionDefinition {
  permission: Permission;
  /** The built-in roles that have it. Custom roles pick it in the role editor. */
  grantedTo: BuiltInRoleId[];
}

/** The open app's permissions and which built-in roles have them, from shared/roles.ts. */
function corePermissions(): PermissionDefinition[] {
  const definitions: PermissionDefinition[] = [];
  for (const role of BUILT_IN_ROLES) {
    for (const permission of role.permissions) {
      let definition = definitions.find((candidate) => candidate.permission === permission);
      if (!definition) {
        definition = { permission, grantedTo: [] };
        definitions.push(definition);
      }
      definition.grantedTo.push(role.id);
    }
  }
  return definitions;
}

const definitions: PermissionDefinition[] = corePermissions();

/** Adds an extension's permission. Registering the same one twice keeps the first. */
export function registerPermission(definition: PermissionDefinition): void {
  if (isPermission(definition.permission)) {
    return;
  }
  definitions.push({ permission: definition.permission, grantedTo: [...definition.grantedTo] });
}

export function isPermission(value: string): value is Permission {
  return definitions.some((definition) => definition.permission === value);
}

/** Every known permission, the open app's first. */
export function allPermissions(): Permission[] {
  return definitions.map((definition) => definition.permission);
}

/** What a built-in role may do: the open app's set plus what extensions granted it. */
export function builtInRolePermissions(roleId: BuiltInRoleId): Permission[] {
  const permissions: Permission[] = [];
  for (const definition of definitions) {
    if (definition.grantedTo.includes(roleId)) {
      permissions.push(definition.permission);
    }
  }
  return permissions;
}

/**
 * A permission that, of the built-in roles, only the Owner has, like the cloud's Manage
 * billing. Only the Owner gives someone a role that holds one.
 */
export function isOwnerOnlyPermission(permission: Permission): boolean {
  const definition = definitions.find((candidate) => candidate.permission === permission);
  if (!definition) {
    return false;
  }
  return definition.grantedTo.length === 1 && definition.grantedTo[0] === OWNER_ROLE_ID;
}

/** A role's stored permissions without any this server doesn't know (from an extension that's no longer installed, say). */
export function knownPermissions(stored: string[]): Permission[] {
  const known: Permission[] = [];
  for (const permission of stored) {
    if (isPermission(permission)) {
      known.push(permission);
    }
  }
  return known;
}
