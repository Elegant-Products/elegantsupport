import type { Role } from "../../shared/types";
import { ApiError } from "../api/client";
import { findRole, newId, notFound, store as appStore } from "../api/mock/store";
import type { CustomRoleInput } from "./api";
import { supportLeadMemberId, supportLeadRole } from "./mock-fixtures";

/**
 * Custom roles in the cloud mock. They live in the open app's mock data
 * (appStore.roles) beside Owner, Admin and Agent: one roles table on the real backend.
 */

/** Adds the demo custom role and gives it to its demo member. Runs when the cloud mock starts. */
export function addDemoCustomRole(): void {
  // A hot reload in development runs this again; the role is already there.
  const alreadyAdded = appStore.roles.some((role) => role.id === supportLeadRole.id);
  if (alreadyAdded) {
    return;
  }
  appStore.roles = [...appStore.roles, structuredClone(supportLeadRole)];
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

export function deleteCustomRole(roleId: string): void {
  findCustomRole(roleId);
  const count = countPeopleWithRole(roleId);
  if (count > 0) {
    throw new ApiError(`${peopleHaveThisRole(count)} Give them another role first.`, 409);
  }
  appStore.roles = appStore.roles.filter((role) => role.id !== roleId);
}
