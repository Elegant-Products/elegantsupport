import type { Role } from "../../shared/types";
import { ApiError } from "../api/client";
import { findRole, newId, notFound, store as appStore } from "../api/mock/store";
import { registerMockTrashKind } from "../api/mock/trash";
import type { CustomRoleInput } from "./api";
import { contractorRole, supportLeadMemberId, supportLeadRole } from "./mock-fixtures";

/**
 * Custom roles in the cloud mock. They live in the open app's mock data
 * (appStore.roles) beside Owner, Admin and Agent: one roles table on the real backend.
 * They go to Trash through the open app's Trash calls, as the kind "customRole".
 */

/** Adds the demo custom roles and gives Support lead to its demo member. Runs when the cloud mock starts. */
export function addDemoCustomRoles(): void {
  // A hot reload in development runs this again; the roles are already there.
  const alreadyAdded = appStore.roles.some((role) => role.id === supportLeadRole.id);
  if (alreadyAdded) {
    return;
  }
  appStore.roles = [...appStore.roles, structuredClone(supportLeadRole), structuredClone(contractorRole)];
  const member = appStore.agents.find((agent) => agent.id === supportLeadMemberId) ?? notFound("teammate");
  member.roleId = supportLeadRole.id;
}

function findCustomRole(roleId: string): Role {
  const role = findRole(roleId);
  if (role.builtIn) {
    throw new ApiError(`${role.name} is a built-in role and can't be changed.`, 409);
  }
  return role;
}

function checkRoleNameIsFree(name: string, roleId: string | undefined): void {
  const lowerName = name.toLowerCase();
  for (const role of appStore.roles) {
    if (role.name.toLowerCase() === lowerName && role.id !== roleId) {
      throw new ApiError(`You already have a role called ${name}. Choose another name.`, 409);
    }
  }
}

export function saveCustomRole(input: CustomRoleInput): Role {
  const name = input.name.trim();
  const description = input.description.trim();
  checkRoleNameIsFree(name, input.id);
  if (input.id) {
    const role = findCustomRole(input.id);
    role.name = name;
    role.description = description;
    role.permissions = [...input.permissions];
    return role;
  }
  const role: Role = { id: newId("cr"), name, description, permissions: [...input.permissions], builtIn: false, trashedAt: null };
  appStore.roles = [...appStore.roles, role];
  return role;
}

function countPeopleWithRole(roleId: string): number {
  let count = 0;
  for (const agent of appStore.agents) {
    if (agent.roleId === roleId) {
      count += 1;
    }
  }
  return count;
}

function peopleHaveThisRole(count: number): string {
  if (count === 1) {
    return "1 person has this role.";
  }
  return `${count} people have this role.`;
}

/** A role can only go to Trash while nobody has it, counting people in Trash, who keep their role. */
function checkRoleCanBeTrashed(role: Role): void {
  const count = countPeopleWithRole(role.id);
  if (count > 0) {
    throw new ApiError(`${peopleHaveThisRole(count)} Give them another role first.`, 409);
  }
}

function customRoles(): Role[] {
  return appStore.roles.filter((role) => !role.builtIn);
}

export function registerCustomRoleTrash(): void {
  registerMockTrashKind("customRole", {
    records: customRoles,
    checkCanTrash: checkRoleCanBeTrashed,
    deleteForever: (role) => {
      appStore.roles = appStore.roles.filter((candidate) => candidate.id !== role.id);
    },
  });
}
