import type { CustomRole, CustomRoleAssignment, CustomRoleInput } from "./api";
import { ApiError } from "../api/client";
import { newId, store as appStore } from "../api/mock/store";
import type { StoredCustomRole } from "./mock-fixtures";
import { notFound, store } from "./mock-store";

/**
 * Custom roles in the cloud mock. The agents they're given to live in the
 * open app's mock data (appStore): one database on the real backend.
 */

const FIXED_ROLE_NAMES = ["owner", "admin", "agent"];

function checkRoleNameIsFree(name: string, roleId: string | undefined): void {
  const lowerName = name.toLowerCase();
  if (FIXED_ROLE_NAMES.includes(lowerName)) {
    throw new ApiError(`${name} is one of the fixed roles. Choose another name.`, 409);
  }
  for (const role of store.customRoles) {
    if (role.name.toLowerCase() === lowerName && role.id !== roleId) {
      throw new ApiError(`You already have a role called ${name}. Choose another name.`, 409);
    }
  }
}

/** Assignments of agents who are still in the workspace; removing an agent drops theirs. */
export function currentAssignments(): CustomRoleAssignment[] {
  const assignments: CustomRoleAssignment[] = [];
  for (const assignment of store.customRoleAssignments) {
    const agentExists = appStore.agents.some((agent) => agent.id === assignment.agentId);
    if (agentExists) {
      assignments.push(assignment);
    }
  }
  return assignments;
}

function memberCount(roleId: string): number {
  let count = 0;
  for (const assignment of currentAssignments()) {
    if (assignment.roleId === roleId) {
      count += 1;
    }
  }
  return count;
}

export function withMemberCount(role: StoredCustomRole): CustomRole {
  return { ...role, memberCount: memberCount(role.id) };
}

export function saveCustomRole(input: CustomRoleInput): CustomRole {
  const name = input.name.trim();
  checkRoleNameIsFree(name, input.id);
  if (input.id) {
    const role = store.customRoles.find((customRole) => customRole.id === input.id) ?? notFound("role");
    role.name = name;
    role.permissions = [...input.permissions];
    return withMemberCount(role);
  }
  const role: StoredCustomRole = { id: newId("cr"), name, permissions: [...input.permissions] };
  store.customRoles = [...store.customRoles, role];
  return withMemberCount(role);
}

function peopleHaveThisRole(count: number): string {
  if (count === 1) {
    return "1 person has this role.";
  }
  return `${count} people have this role.`;
}

export function deleteCustomRole(roleId: string): void {
  const count = memberCount(roleId);
  if (count > 0) {
    throw new ApiError(`${peopleHaveThisRole(count)} Give them another role first.`, 409);
  }
  store.customRoles = store.customRoles.filter((role) => role.id !== roleId);
}

export function setAgentCustomRole(agentId: string, roleId: string | null): void {
  const agent = appStore.agents.find((candidate) => candidate.id === agentId) ?? notFound("teammate");
  const otherAssignments = store.customRoleAssignments.filter((assignment) => assignment.agentId !== agentId);
  if (roleId === null) {
    store.customRoleAssignments = otherAssignments;
    return;
  }
  const roleExists = store.customRoles.some((role) => role.id === roleId);
  if (!roleExists) {
    notFound("role");
  }
  agent.role = "agent";
  store.customRoleAssignments = [...otherAssignments, { agentId, roleId }];
}
