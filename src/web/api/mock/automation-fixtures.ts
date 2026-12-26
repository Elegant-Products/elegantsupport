import type { AutoCloseSettings, AutomationRule, BusinessHours, TimeRange } from "../../../shared/types";

const HOUR = 60 * 60_000;
const DAY = 24 * HOUR;

function ago(ms: number): string {
  return new Date(Date.now() - ms).toISOString();
}

/** The demo workspace's business hours: weekdays in London, closed on the UK's winter bank holidays. */

function officeHours(): TimeRange[] {
  return [{ start: "09:00", end: "17:30" }];
}

export const businessHours: BusinessHours = {
  timezone: "Europe/London",
  days: {
    monday: officeHours(),
    tuesday: officeHours(),
    wednesday: officeHours(),
    thursday: officeHours(),
    friday: [
      { start: "09:00", end: "12:30" },
      { start: "13:30", end: "16:00" },
    ],
    saturday: [],
    sunday: [],
  },
  holidays: [
    { date: "2026-12-25", name: "Christmas Day" },
    { date: "2026-12-28", name: "Boxing Day (substitute)" },
    { date: "2027-01-01", name: "New Year's Day" },
  ],
  awayReply: {
    enabled: true,
    answersEmail: true,
    body: "Thanks for writing in. Our team is offline right now: we answer Monday to Friday, 9am to 5:30pm UK time. We'll reply as soon as we're back.",
  },
};

/**
 * Two rules the demo workspace runs on new conversations. Their effect shows in the
 * inbox: #1035 reads "Assigned by rule: Billing to Mei" and #1040 "Assigned by
 * rule: Refund requests to Asad".
 */
export const automationRules: AutomationRule[] = [
  {
    id: "ar_billing",
    name: "Billing",
    enabled: true,
    trigger: "conversation_created",
    conditions: [
      { kind: "mailbox", mailboxId: "mb_billing" },
      { kind: "subjectContains", text: "invoice" },
    ],
    actions: [
      { kind: "assign", to: { kind: "agent", agentId: "ag_mei" } },
      { kind: "setPriority", priority: "low" },
    ],
    lastRunAt: ago(3 * DAY),
    runCount: 34,
    trashedAt: null,
  },
  {
    id: "ar_refunds",
    name: "Refund requests",
    enabled: true,
    trigger: "conversation_created",
    conditions: [{ kind: "subjectContains", text: "refund" }],
    actions: [
      { kind: "addTag", tagId: "tg_refund" },
      { kind: "assign", to: { kind: "team", teamId: "tm_billing" } },
    ],
    lastRunAt: ago(3 * HOUR),
    runCount: 12,
    trashedAt: null,
  },
];

export const autoClose: AutoCloseSettings = { enabled: true, days: 7 };

/** Which member of each team got the team's last round-robin conversation, by team id: Asad had Billing's, so Daniel, Billing's other member, is next. */
export const lastRoundRobinAgents: Record<string, string> = { tm_billing: "ag_asad" };
