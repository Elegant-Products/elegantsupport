import type { Billing, ImportJob, ImportSource, Integration, ReportSummary, Role } from "../../shared/types";
import { satisfactionPercent } from "../../shared/satisfaction";
import { scoresSince } from "../api/mock/satisfaction";
import type { ReportRange, WorkspaceMembership } from "./api";

/**
 * Example data for the cloud mock (mock.ts): "Lumen Plugins" on the Cloud
 * plan. Dates are relative to page load.
 */

const DAY = 24 * 60 * 60 * 1000;
const now = Date.now();

function daysFromNow(days: number): string {
  return new Date(now + days * DAY).toISOString();
}

function daysAgo(days: number): string {
  return daysFromNow(-days);
}

// ---------- Billing, integrations and imports ----------

export const billingFixture: Billing = {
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

export const integrationsFixture: Integration[] = [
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
export const connectedAccountNames: Record<Integration["id"], string> = {
  slack: "Lumen Plugins workspace",
  github: "lumen-plugins",
  stripe: "Lumen Plugins",
  fluentcart: "lumenplugins.com",
  edd: "lumenplugins.com",
  freemius: "Lumen Plugins",
};

export const sourceNames: Record<ImportSource, string> = {
  helpscout: "Help Scout",
  fluentsupport: "FluentSupport",
  freshdesk: "Freshdesk",
  zendesk: "Zendesk",
};

/** How much each helpdesk would bring over. */
export const importSizes: Record<ImportSource, { tickets: number; customers: number; articles: number }> = {
  helpscout: { tickets: 1482, customers: 536, articles: 41 },
  fluentsupport: { tickets: 640, customers: 212, articles: 0 },
  freshdesk: { tickets: 2110, customers: 803, articles: 58 },
  zendesk: { tickets: 3825, customers: 1290, articles: 94 },
};

/** An import job plus what the mock needs to move it forward. */
export interface MockImport {
  job: ImportJob;
  customersTotal: number;
  articlesTotal: number;
  willFail: boolean;
}

export const completedHelpScoutImport: MockImport = {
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

export const registeredEmails = ["sara@lumenplugins.com"];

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
  slaBreaches: number;
  aiResolutionRate: number;
}

const rangeFigures: Record<ReportRange, RangeFigures> = {
  7: { medianFirstResponseMinutes: 38, slaBreaches: 3, aiResolutionRate: 31 },
  30: { medianFirstResponseMinutes: 44, slaBreaches: 11, aiResolutionRate: 28 },
  90: { medianFirstResponseMinutes: 52, slaBreaches: 29, aiResolutionRate: 22 },
};

/** CSAT comes from the ratings customers gave in the open app's mock, so the report and the tickets agree. */
function csatPercentFor(rangeDays: ReportRange): number | null {
  const since = new Date(Date.now() - rangeDays * DAY);
  return satisfactionPercent(scoresSince(since));
}

export function buildReportSummary(rangeDays: ReportRange): ReportSummary {
  const dailyCreated = buildDailySeries(rangeDays, 14, 2);
  const dailyResolved = buildDailySeries(rangeDays, 13, 5);
  const figures = rangeFigures[rangeDays];
  return {
    rangeDays,
    ticketsCreated: sum(dailyCreated),
    ticketsResolved: sum(dailyResolved),
    medianFirstResponseMinutes: figures.medianFirstResponseMinutes,
    csatPercent: csatPercentFor(rangeDays),
    slaBreaches: figures.slaBreaches,
    aiResolutionRate: figures.aiResolutionRate,
    dailyCreated,
    dailyResolved,
  };
}

// ---------- Workspaces and custom roles ----------

export const membershipsFixture: WorkspaceMembership[] = [
  { workspaceId: "ws_lumen", name: "Lumen Plugins", role: "owner", region: "eu", billingStatus: "trialing", current: true },
  { workspaceId: "ws_northwind", name: "Northwind Apps", role: "admin", region: "us", billingStatus: "active", current: false },
];

/** The demo custom role. Jonas Berg has it, so moving it to Trash shows who still has the role. */
export const supportLeadRole: Role = {
  id: "cr_support_lead",
  name: "Support lead",
  description: "Runs the queue: settings, the knowledge base, reports and deleting tickets, but not the team or billing.",
  permissions: ["manageSettings", "editKnowledgeBase", "viewReports", "workTickets", "deleteTickets"],
  builtIn: false,
  trashedAt: null,
};

export const supportLeadMemberId = "ag_jonas";

/** A custom role already in Trash, so the Trash page's Custom roles tab has something in it. */
export const contractorRole: Role = {
  id: "cr_contractor",
  name: "Contractor",
  description: "Answers tickets during launches. Nothing else.",
  permissions: ["workTickets"],
  builtIn: false,
  trashedAt: daysAgo(4),
};
