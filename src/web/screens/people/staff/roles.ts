import type { TFunction } from "i18next";
import type { AgentRole, Permission } from "../../../../shared/types";
import type { SelectOption } from "../../../components/select";

/**
 * The fixed roles and what each one may do. Labels live in people.json:
 * roleNames.<role>, roles.descriptions.<role>, permissions.<permission>
 * and permissionGroups.<group>.
 */

export type PermissionGroupId = "workspace" | "content" | "tickets";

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

export const fixedRoles: AgentRole[] = ["owner", "admin", "agent"];

const adminPermissions: Permission[] = ["manageTeam", "manageSettings", "editKnowledgeBase", "viewReports", "workTickets", "deleteTickets"];
const agentPermissions: Permission[] = ["viewReports", "workTickets"];

export function permissionsForRole(role: AgentRole): Permission[] {
  if (role === "owner") {
    return allPermissions();
  }
  if (role === "admin") {
    return adminPermissions;
  }
  return agentPermissions;
}

/** The roles you can give someone. There's one owner, so Owner isn't offered. */
export function assignableRoleOptions(t: TFunction): SelectOption<AgentRole>[] {
  return [
    { value: "admin", label: t("people:roleNames.admin") },
    { value: "agent", label: t("people:roleNames.agent") },
  ];
}
