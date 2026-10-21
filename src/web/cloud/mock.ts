import type { CustomDomain, DataRegion, ImportJob, ImportSource } from "../../shared/types";
import { ApiError } from "../api/client";
import { respond } from "../api/mock/simulate";
// The open app's mock data, for the agents behind custom role assignments (one database on the real backend).
import { newId, store as appStore } from "../api/mock/store";
import type { CloudApiClient, CustomRole, CustomRoleAssignment, CustomRoleInput, ImportCredentials, WorkspaceMembership } from "./api";
import {
  billingFixture,
  buildReportSummary,
  completedHelpScoutImport,
  connectedAccountNames,
  customRoleAssignmentsFixture,
  customRolesFixture,
  importSizes,
  integrationsFixture,
  membershipsFixture,
  registeredEmails,
  sourceNames,
  type MockImport,
  type StoredCustomRole,
} from "./mock-fixtures";

/**
 * In-memory CloudApiClient for the dummy frontend. Like the open app's mock
 * (src/web/api/mock/mock-api.ts) it answers through respond(), so each call
 * waits like a network request and any method listed in ?fail=… throws.
 *
 * Try it:
 * - A running import moves forward each time the import list is fetched.
 * - An API key that starts with "bad" makes the import fail part-way through.
 * - A new custom domain moves from waiting for DNS to active over a few polls.
 * - Signing up with sara@lumenplugins.com shows the "already registered" error.
 * - Jonas Berg has the custom role Support lead, so deleting it is refused until he has another role.
 */

// ---------- Store ----------

const store = {
  billing: structuredClone(billingFixture),
  integrations: structuredClone(integrationsFixture),
  imports: [completedHelpScoutImport],
  region: "eu" as DataRegion,
  domain: { hostname: null, status: "not_set", cnameTarget: "help.elegantsupport.ai" } as CustomDomain,
  domainPolls: 0,
  memberships: structuredClone(membershipsFixture),
  /** The demo account already used its trial on Lumen Plugins. */
  trialUsedOn: "Lumen Plugins" as string | null,
  customRoles: structuredClone(customRolesFixture),
  customRoleAssignments: structuredClone(customRoleAssignmentsFixture),
};

function notFound(what: string): never {
  throw new ApiError(`This ${what} doesn't exist or was removed.`, 404);
}

// ---------- Custom roles ----------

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
function currentAssignments(): CustomRoleAssignment[] {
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

function withMemberCount(role: StoredCustomRole): CustomRole {
  return { ...role, memberCount: memberCount(role.id) };
}

function saveCustomRole(input: CustomRoleInput): CustomRole {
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

function deleteCustomRole(roleId: string): void {
  const count = memberCount(roleId);
  if (count > 0) {
    throw new ApiError(`${peopleHaveThisRole(count)} Give them another role first.`, 409);
  }
  store.customRoles = store.customRoles.filter((role) => role.id !== roleId);
}

function setAgentCustomRole(agentId: string, roleId: string | null): void {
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

// ---------- Imports ----------

/** Moves one running import forward by a fifth, or fails it if the key was rejected. */
function advanceImport(entry: MockImport): void {
  const job = entry.job;
  if (job.status !== "running") {
    return;
  }
  if (entry.willFail && job.ticketsImported > 0) {
    job.status = "failed";
    job.error = `${sourceNames[job.source]} didn't accept this API key. Check the key and try again.`;
    return;
  }
  const step = Math.ceil(job.ticketsTotal * 0.2);
  job.ticketsImported = Math.min(job.ticketsTotal, job.ticketsImported + step);
  const share = job.ticketsImported / job.ticketsTotal;
  job.customersImported = Math.round(entry.customersTotal * share);
  job.articlesImported = Math.round(entry.articlesTotal * share);
  if (job.ticketsImported === job.ticketsTotal) {
    job.status = "completed";
  }
}

function needsSubdomain(source: ImportSource): boolean {
  return source === "freshdesk" || source === "zendesk";
}

function checkImportCredentials(source: ImportSource, credentials: ImportCredentials): void {
  const name = sourceNames[source];
  if (credentials.apiKey.trim() === "") {
    throw new ApiError(`Enter your ${name} API key to start the import.`, 400);
  }
  if (needsSubdomain(source) && !credentials.subdomainOrUrl?.trim()) {
    throw new ApiError(`Enter your ${name} subdomain to start the import.`, 400);
  }
}

function createImport(source: ImportSource, credentials: ImportCredentials): MockImport {
  const size = importSizes[source];
  const job: ImportJob = {
    id: newId("imp"),
    source,
    status: "running",
    startedAt: new Date().toISOString(),
    ticketsImported: 0,
    ticketsTotal: size.tickets,
    customersImported: 0,
    articlesImported: 0,
    error: null,
  };
  return {
    job,
    customersTotal: size.customers,
    articlesTotal: size.articles,
    willFail: credentials.apiKey.trim().toLowerCase().startsWith("bad"),
  };
}

// ---------- Custom domain ----------

const POLLS_PER_DOMAIN_STEP = 2;

/** Each fetch moves a new domain one step closer to active. */
function advanceDomain(): void {
  const domain = store.domain;
  if (domain.status === "not_set" || domain.status === "active") {
    return;
  }
  store.domainPolls += 1;
  if (store.domainPolls > POLLS_PER_DOMAIN_STEP * 2) {
    domain.status = "active";
  } else if (store.domainPolls > POLLS_PER_DOMAIN_STEP) {
    domain.status = "issuing_certificate";
  }
}

export function createCloudMockApi(): CloudApiClient {
  return {
    // ---------- Billing ----------
    getBilling: () => respond("getBilling", () => store.billing),
    setAddOn: (addOnId, active) =>
      respond("setAddOn", () => {
        const addOn = store.billing.addOns.find((candidate) => candidate.id === addOnId) ?? notFound("add-on");
        if (addOn.pricePerMonth === null) {
          throw new ApiError("This add-on isn't on sale yet. Join the waitlist and we'll tell you when it is.", 409);
        }
        addOn.active = active;
        return addOn;
      }),

    // ---------- Import ----------
    listImportJobs: () =>
      respond("listImportJobs", () => {
        for (const entry of store.imports) {
          advanceImport(entry);
        }
        return store.imports.map((entry) => entry.job).reverse();
      }),
    startImport: (source, credentials) =>
      respond("startImport", () => {
        checkImportCredentials(source, credentials);
        const alreadyRunning = store.imports.some((entry) => entry.job.source === source && entry.job.status === "running");
        if (alreadyRunning) {
          throw new ApiError(`A ${sourceNames[source]} import is already running. Wait for it to finish, then start another.`, 409);
        }
        const entry = createImport(source, credentials);
        store.imports = [...store.imports, entry];
        return entry.job;
      }),

    // ---------- Integrations ----------
    listIntegrations: () => respond("listIntegrations", () => store.integrations),
    connectIntegration: (integrationId) =>
      respond("connectIntegration", () => {
        const integration = store.integrations.find((candidate) => candidate.id === integrationId) ?? notFound("integration");
        integration.connected = true;
        integration.connectedAccount = connectedAccountNames[integrationId];
        return integration;
      }),
    disconnectIntegration: (integrationId) =>
      respond("disconnectIntegration", () => {
        const integration = store.integrations.find((candidate) => candidate.id === integrationId) ?? notFound("integration");
        integration.connected = false;
        integration.connectedAccount = null;
        return integration;
      }),

    // ---------- Data region and domain ----------
    getDataRegion: () => respond("getDataRegion", () => store.region),
    getCustomDomain: () =>
      respond("getCustomDomain", () => {
        advanceDomain();
        return store.domain;
      }),
    setCustomDomain: (hostname) =>
      respond("setCustomDomain", () => {
        const cleaned = hostname.trim().toLowerCase();
        if (cleaned === "") {
          throw new ApiError("Enter the hostname you want to use, like help.yourcompany.com.", 400);
        }
        store.domain = { hostname: cleaned, status: "pending_dns", cnameTarget: store.domain.cnameTarget };
        store.domainPolls = 0;
        return store.domain;
      }),
    removeCustomDomain: () =>
      respond("removeCustomDomain", () => {
        store.domain = { hostname: null, status: "not_set", cnameTarget: store.domain.cnameTarget };
        store.domainPolls = 0;
        return store.domain;
      }),

    // ---------- Reports ----------
    getReportSummary: (rangeDays) => respond("getReportSummary", () => buildReportSummary(rangeDays)),

    // ---------- Sign-up ----------
    signUp: (input) =>
      respond("signUp", () => {
        if (registeredEmails.includes(input.email.trim().toLowerCase())) {
          throw new ApiError("An account with this email already exists. Sign in instead.", 409);
        }
      }),

    // ---------- Workspaces ----------
    listWorkspaces: () => respond("listWorkspaces", () => store.memberships),
    getTrialEligibility: () => respond("getTrialEligibility", () => ({ eligible: store.trialUsedOn === null, usedOn: store.trialUsedOn })),
    createWorkspace: ({ name, region }) =>
      respond("createWorkspace", () => {
        const trimmed = name.trim();
        const taken = store.memberships.some((membership) => membership.name.toLowerCase() === trimmed.toLowerCase());
        if (taken) {
          throw new ApiError(`You already have a workspace called ${trimmed}. Choose another name.`, 409);
        }
        const startsTrial = store.trialUsedOn === null;
        if (startsTrial) {
          store.trialUsedOn = trimmed;
        }
        const created: WorkspaceMembership = {
          workspaceId: newId("ws"),
          name: trimmed,
          role: "owner",
          region,
          billingStatus: startsTrial ? "trialing" : "active",
          current: true,
        };
        for (const membership of store.memberships) {
          membership.current = false;
        }
        store.memberships = [...store.memberships, created];
        return created;
      }),
    switchWorkspace: (workspaceId) =>
      respond("switchWorkspace", () => {
        const target = store.memberships.find((membership) => membership.workspaceId === workspaceId) ?? notFound("workspace");
        for (const membership of store.memberships) {
          membership.current = membership.workspaceId === workspaceId;
        }
        return target;
      }),

    // ---------- Custom roles ----------
    listCustomRoles: () => respond("listCustomRoles", () => store.customRoles.map(withMemberCount)),
    saveCustomRole: (input) => respond("saveCustomRole", () => saveCustomRole(input)),
    deleteCustomRole: (roleId) => respond("deleteCustomRole", () => deleteCustomRole(roleId)),
    listCustomRoleAssignments: () => respond("listCustomRoleAssignments", currentAssignments),
    setAgentCustomRole: (agentId, roleId) => respond("setAgentCustomRole", () => setAgentCustomRole(agentId, roleId)),
  };
}
