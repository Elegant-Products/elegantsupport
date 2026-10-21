import type { Billing, CustomDomain, DataRegion, ImportJob, ImportSource, Integration, ReportSummary } from "../../shared/types";
import { ApiError } from "../api";
import { failingMethods } from "../api/mock/simulate";
// The open app's mock data, for the agents behind custom role assignments (one database on the real backend).
import { store as appStore } from "../api/mock/store";
import type { CloudApiClient, CustomRole, CustomRoleAssignment, CustomRoleInput, ImportCredentials, ReportRange, WorkspaceMembership } from "./api";

/**
 * In-memory CloudApiClient for the dummy frontend, built the same way as
 * src/web/api/mock/mock-api.ts: each call waits like a network request, and
 * any method listed in ?fail=… throws, so every screen's loading and error
 * states can be seen.
 *
 * Try it:
 * - A running import moves forward each time the import list is fetched.
 * - An API key that starts with "bad" makes the import fail part-way through.
 * - A new custom domain moves from waiting for DNS to active over a few polls.
 * - Signing up with sara@lumenplugins.com shows the "already registered" error.
 * - Jonas Berg has the custom role Support lead, so deleting it is refused until he has another role.
 */

const DAY = 24 * 60 * 60 * 1000;
const now = Date.now();

function daysFromNow(days: number): string {
  return new Date(now + days * DAY).toISOString();
}

function daysAgo(days: number): string {
  return daysFromNow(-days);
}

// ---------- Fixtures: "Lumen Plugins" on the Cloud plan ----------

const billingFixture: Billing = {
  planName: "Cloud",
  pricePerMonth: 49,
  status: "trialing",
  trialEndsAt: daysFromNow(11),
  renewsAt: null,
  cardLast4: null,
  addOns: [
    {
      id: "ai_teammate",
      name: "AI teammate",
      description: "An AI teammate that drafts replies from your knowledge base, hosted for you.",
      pricePerMonth: null,
      active: false,
    },
    {
      id: "advanced_reports",
      name: "Advanced reports",
      description: "Adds customer satisfaction, SLA breaches and AI resolution rate to your reports.",
      pricePerMonth: null,
      active: false,
    },
  ],
  invoices: [],
};

const integrationsFixture: Integration[] = [
  {
    id: "slack",
    name: "Slack",
    description: "Post new and urgent tickets to a Slack channel so the team sees them.",
    connected: false,
    connectedAccount: null,
  },
  {
    id: "github",
    name: "GitHub",
    description: "Link a ticket to a GitHub issue when a customer reports a bug.",
    connected: false,
    connectedAccount: null,
  },
  {
    id: "stripe",
    name: "Stripe",
    description: "Show a customer's Stripe payments and subscription next to their ticket.",
    connected: false,
    connectedAccount: null,
  },
  {
    id: "fluentcart",
    name: "FluentCart",
    description: "Show a customer's FluentCart licences and orders next to their ticket.",
    connected: true,
    connectedAccount: "lumenplugins.com",
  },
  {
    id: "edd",
    name: "Easy Digital Downloads",
    description: "Show a customer's Easy Digital Downloads licences and purchases next to their ticket.",
    connected: false,
    connectedAccount: null,
  },
  {
    id: "freemius",
    name: "Freemius",
    description: "Show a customer's Freemius licences and plan next to their ticket.",
    connected: false,
    connectedAccount: null,
  },
];

/** The account name shown once an integration is connected. */
const connectedAccountNames: Record<Integration["id"], string> = {
  slack: "Lumen Plugins workspace",
  github: "lumen-plugins",
  stripe: "Lumen Plugins",
  fluentcart: "lumenplugins.com",
  edd: "lumenplugins.com",
  freemius: "Lumen Plugins",
};

const sourceNames: Record<ImportSource, string> = {
  helpscout: "Help Scout",
  fluentsupport: "FluentSupport",
  freshdesk: "Freshdesk",
  zendesk: "Zendesk",
};

/** How much each helpdesk would bring over. */
const importSizes: Record<ImportSource, { tickets: number; customers: number; articles: number }> = {
  helpscout: { tickets: 1482, customers: 536, articles: 41 },
  fluentsupport: { tickets: 640, customers: 212, articles: 0 },
  freshdesk: { tickets: 2110, customers: 803, articles: 58 },
  zendesk: { tickets: 3825, customers: 1290, articles: 94 },
};

/** An import job plus what the mock needs to move it forward. */
interface MockImport {
  job: ImportJob;
  customersTotal: number;
  articlesTotal: number;
  willFail: boolean;
}

const completedHelpScoutImport: MockImport = {
  job: {
    id: "imp_helpscout_1",
    source: "helpscout",
    status: "completed",
    startedAt: daysAgo(9),
    ticketsImported: 1482,
    ticketsTotal: 1482,
    customersImported: 536,
    articlesImported: 41,
    error: null,
  },
  customersTotal: 536,
  articlesTotal: 41,
  willFail: false,
};

const registeredEmails = ["sara@lumenplugins.com"];

// ---------- Report data ----------

/** A repeatable daily series: quieter weekends, a gentle wave, no randomness. */
function buildDailySeries(days: number, weekdayBase: number, offset: number): number[] {
  const series: number[] = [];
  const today = new Date(now);
  for (let index = 0; index < days; index += 1) {
    const date = new Date(today.getTime() - (days - 1 - index) * DAY);
    const dayOfWeek = date.getDay();
    const isWeekend = dayOfWeek === 0 || dayOfWeek === 6;
    const weekendFactor = isWeekend ? 0.4 : 1;
    const wave = 1 + 0.25 * Math.sin((index + offset) * 0.9);
    series.push(Math.round(weekdayBase * weekendFactor * wave));
  }
  return series;
}

function sum(values: number[]): number {
  let total = 0;
  for (const value of values) {
    total += value;
  }
  return total;
}

interface RangeFigures {
  medianFirstResponseMinutes: number;
  csatPercent: number;
  slaBreaches: number;
  aiResolutionRate: number;
}

const rangeFigures: Record<ReportRange, RangeFigures> = {
  7: { medianFirstResponseMinutes: 38, csatPercent: 94, slaBreaches: 3, aiResolutionRate: 31 },
  30: { medianFirstResponseMinutes: 44, csatPercent: 93, slaBreaches: 11, aiResolutionRate: 28 },
  90: { medianFirstResponseMinutes: 52, csatPercent: 91, slaBreaches: 29, aiResolutionRate: 22 },
};

function buildReportSummary(rangeDays: ReportRange): ReportSummary {
  const dailyCreated = buildDailySeries(rangeDays, 14, 2);
  const dailyResolved = buildDailySeries(rangeDays, 13, 5);
  const figures = rangeFigures[rangeDays];
  return {
    rangeDays,
    ticketsCreated: sum(dailyCreated),
    ticketsResolved: sum(dailyResolved),
    medianFirstResponseMinutes: figures.medianFirstResponseMinutes,
    csatPercent: figures.csatPercent,
    slaBreaches: figures.slaBreaches,
    aiResolutionRate: figures.aiResolutionRate,
    dailyCreated,
    dailyResolved,
  };
}

// ---------- Store ----------

const membershipsFixture: WorkspaceMembership[] = [
  { workspaceId: "ws_lumen", name: "Lumen Plugins", role: "owner", region: "eu", billingStatus: "trialing", current: true },
  { workspaceId: "ws_northwind", name: "Northwind Apps", role: "admin", region: "us", billingStatus: "active", current: false },
];

/** A custom role as stored. Its member count comes from the assignments. */
type StoredCustomRole = Omit<CustomRole, "memberCount">;

const customRolesFixture: StoredCustomRole[] = [
  {
    id: "cr_support_lead",
    name: "Support lead",
    permissions: ["manageSettings", "editKnowledgeBase", "viewReports", "workTickets", "deleteTickets"],
  },
];

const customRoleAssignmentsFixture: CustomRoleAssignment[] = [{ agentId: "ag_jonas", roleId: "cr_support_lead" }];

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

let idCounter = 1;
function newId(prefix: string): string {
  idCounter += 1;
  return `${prefix}_${Date.now().toString(36)}${idCounter}`;
}

function wait(): Promise<void> {
  const ms = 250 + Math.random() * 450;
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Waits like a network call, then fails if the method is in ?fail=… */
async function respond<T>(method: string, produce: () => T): Promise<T> {
  await wait();
  if (failingMethods().has(method)) {
    throw new ApiError("We couldn't reach the server. Check your connection and try again.", 503);
  }
  // Copy so screens never mutate the store by accident.
  return structuredClone(produce());
}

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

    signUp: (input) =>
      respond("signUp", () => {
        if (registeredEmails.includes(input.email.trim().toLowerCase())) {
          throw new ApiError("An account with this email already exists. Sign in instead.", 409);
        }
      }),
  };
}
