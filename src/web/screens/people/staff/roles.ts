import type { TFunction } from "i18next";
import type { Agent, BuiltInRoleId, Id, Permission, Role } from "../../../../shared/types";
import type { SelectOption } from "../../../components/select";

/**
 * Permissions and role helpers. Permission labels live in people.json:
 * permissions.<permission> and permissionGroups.<group>. Owner, Admin and Agent
 * take their name and description from people.json (roles.<id>.name and
 * .description); custom roles show the name and description they were saved with.
 */

type PermissionGroupId = "workspace" | "content" | "tickets";

export interface PermissionGroup {
  id: PermissionGroupId;
  permissions: Permission[];
}

/** Every permission, grouped, in the order they're listed on screen. */
export const permissionGroups: PermissionGroup[] = [
  { id: "workspace", permissions: ["manageBilling", "manageTeam", "manageSettings"] },
  { id: "content", permissions: ["editKnowledgeBase", "viewReports"] },
  { id: "tickets", permissions: ["workTickets", "deleteTickets"] },
];

export function allPermissions(): Permission[] {
  const permissions: Permission[] = [];
  for (const group of permissionGroups) {
    permissions.push(...group.permissions);
  }
  return permissions;
}

/** There's one owner, and nobody can be given or lose the role. */
export const OWNER_ROLE_ID: BuiltInRoleId = "owner";

/** The role an invitation starts with. */
export const DEFAULT_INVITE_ROLE_ID: BuiltInRoleId = "agent";

export function agentsWithRole(agents: Agent[], roleId: Id): Agent[] {
  const members: Agent[] = [];
  for (const agent of agents) {
    if (agent.roleId === roleId) {
      members.push(agent);
    }
  }
  return members;
}

/** Owner, Admin or Agent by its id, in the dashboard's language. */
export function builtInRoleName(roleId: BuiltInRoleId, t: TFunction): string {
  return t(`people:roles.${roleId}.name`);
}

/** The name to show for a role. */
export function roleLabel(role: Role, t: TFunction): string {
  if (role.builtIn) {
    return t(`people:roles.${role.id}.name`);
  }
  return role.name;
}

/** The description to show for a role. A custom role's may be empty. */
export function roleDescription(role: Role, t: TFunction): string {
  if (role.builtIn) {
    return t(`people:roles.${role.id}.description`);
  }
  return role.description;
}

/** A role as a dropdown option. Custom roles say so under their name. */
export function roleOption(role: Role, t: TFunction): SelectOption {
  const label = roleLabel(role, t);
  if (role.builtIn) {
    return { value: role.id, label };
  }
  return { value: role.id, label, description: t("people:roles.customRole") };
}

/** The roles you can give someone: every role except Owner. */
export function assignableRoleOptions(roles: Role[], t: TFunction): SelectOption[] {
  const options: SelectOption[] = [];
  for (const role of roles) {
    if (role.id !== OWNER_ROLE_ID) {
      options.push(roleOption(role, t));
    }
  }
  return options;
}
