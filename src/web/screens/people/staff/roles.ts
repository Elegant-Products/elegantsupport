import type { TFunction } from "i18next";
import { OWNER_ROLE_ID } from "../../../../shared/roles";
import type { Agent, BuiltInRoleId, Id, Role } from "../../../../shared/types";
import type { SelectOption } from "../../../components/select";

/**
 * Role helpers. Owner, Admin and Agent take their name and description from
 * people.json (roles.<id>.name and .description); custom roles show the name and
 * description they were saved with. Permissions and their labels are registered
 * with registerPermission (extensions.ts).
 */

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
