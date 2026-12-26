import { and, asc, eq, isNull, sql } from "drizzle-orm";
import { isOpenAt } from "../../shared/business-hours";
import type {
  AutomationAction,
  AutomationAssignee,
  AutomationCondition,
  AutomationRule,
  AutomationTrigger,
  BusinessHours,
  Id,
  TicketPatch,
  TicketSummary,
} from "../../shared/types";
import { runTogether, type Db, type Statement } from "../db/client";
import { automationRules, customers, savedReplies, workspaces } from "../db/schema";
import { sendReplyEmail } from "../hooks/email";
import { publishLiveEvent } from "../hooks/realtime";
import { AUTOMATION_AUTHOR_ID } from "../ai/author";
import { isoTime } from "../lib/time";
import { findAvailableAgent, findLiveSavedReply, isLiveTag, toAutomationRule } from "./automation-records";
import { mayReplyAutomatically } from "./automatic-replies";
import { getBusinessHours } from "./business-hours";
import { someoneIsOnline } from "./chat-team";
import { takeNextTurn, type TeamMember } from "./round-robin";
import { addEvent, addThreadMessage } from "./thread";
import type { TicketChanger } from "./ticket-effects";
import { getTicketSummary } from "./ticket-records";
import { changeTicket } from "./tickets";
import { toWorkspace } from "./workspace";

/**
 * The automation engine, with the mock's rules (src/web/api/mock/automation-engine.ts):
 *
 * - A new conversation from email or the widget's form while the team is closed gets
 *   the out-of-hours reply first. A live chat has its own away message.
 * - The out-of-hours reply and saved replies are skipped where mayReplyAutomatically
 *   (domain/automatic-replies.ts) says no.
 * - Rules run top to bottom. Each rule sees what the rules above it did (a tag one
 *   added, say).
 * - A rule changes a ticket through changeTicket, like an agent, so the change has the
 *   same consequences (the rating request on close, webhooks, the assignee's
 *   notification, live updates), except that it never sets off more rules: two rules
 *   can't keep triggering each other.
 * - An action whose teammate, team, tag or saved reply has gone since the rule was
 *   saved is skipped.
 */

/** One run of the rules over one ticket. `ticket` is re-read after every change, so later rules see it. */
interface Run {
  env: Env;
  db: Db;
  workspaceId: Id;
  workspaceName: string;
  hours: BusinessHours;
  now: Date;
  ticket: TicketSummary;
  customerEmail: string;
  /** Something changed, so open dashboards need to hear about it. */
  changed: boolean;
}

// ---------- Conditions ----------

function matches(run: Run, condition: AutomationCondition): boolean {
  const ticket = run.ticket;
  if (condition.kind === "mailbox") {
    return ticket.mailboxId === condition.mailboxId;
  }
  if (condition.kind === "channel") {
    return ticket.channel === condition.channel;
  }
  if (condition.kind === "tag") {
    return ticket.tagIds.includes(condition.tagId);
  }
  if (condition.kind === "subjectContains") {
    return ticket.subject.toLowerCase().includes(condition.text.trim().toLowerCase());
  }
  if (condition.kind === "emailDomain") {
    const domain = condition.domain.trim().toLowerCase().replace(/^@/, "");
    return run.customerEmail.endsWith(`@${domain}`);
  }
  return isOpenAt(run.hours, run.now) === condition.open;
}

function matchesAll(run: Run, rule: AutomationRule): boolean {
  for (const condition of rule.conditions) {
    if (!matches(run, condition)) {
      return false;
    }
  }
  return true;
}

// ---------- Actions ----------

function firstName(fullName: string): string {
  return fullName.split(" ")[0];
}

/** The rule as the one changing the ticket: "The rule “Billing” assigned you a ticket". */
function ruleChanger(run: Run, rule: AutomationRule): TicketChanger {
  return { workspaceId: run.workspaceId, actor: { id: rule.id, name: `The rule “${rule.name}”` }, byRule: true };
}

async function change(run: Run, rule: AutomationRule, patch: TicketPatch): Promise<void> {
  run.ticket = await changeTicket(run.env, run.db, ruleChanger(run, rule), run.ticket.id, patch, run.now);
  run.changed = true;
}

async function assigneeFor(run: Run, to: AutomationAssignee): Promise<TeamMember | null> {
  if (to.kind === "team") {
    return takeNextTurn(run.db, run.workspaceId, to.teamId);
  }
  return findAvailableAgent(run.db, run.workspaceId, to.agentId);
}

/** Assigns the ticket and says so in the thread: "Assigned by rule: Billing to Mei". */
async function assign(run: Run, rule: AutomationRule, to: AutomationAssignee): Promise<void> {
  const agent = await assigneeFor(run, to);
  if (!agent) {
    return;
  }
  await change(run, rule, { assignee: { kind: "agent", agentId: agent.id } });
  const event = { ticketId: run.ticket.id, event: "assignedByRule" as const, authorId: rule.id, authorName: rule.name, detail: firstName(agent.name) };
  await runTogether(run.db, addEvent(run.db, run.workspaceId, event, run.now));
}

async function addTag(run: Run, rule: AutomationRule, tagId: Id): Promise<void> {
  if (run.ticket.tagIds.includes(tagId) || !(await isLiveTag(run.db, run.workspaceId, tagId))) {
    return;
  }
  await change(run, rule, { tagIds: [...run.ticket.tagIds, tagId] });
}

/** A reply the workspace sends by itself, signed with its name, then emailed like an agent's reply. Nothing happens when it may not reply. */
async function sendWorkspaceReply(run: Run, authorId: Id, body: string, extra: Statement[]): Promise<void> {
  if ((await mayReplyAutomatically(run.db, run.workspaceId, run.ticket, run.now)) !== "yes") {
    return;
  }
  const reply = addThreadMessage(
    run.db,
    run.workspaceId,
    { ticketId: run.ticket.id, kind: "reply", authorId, authorName: run.workspaceName, body, signature: null, senderEmail: null, files: [] },
    run.now,
  );
  await runTogether(run.db, [...reply.statements, ...extra]);
  await sendReplyEmail(run.env, run.db, run.workspaceId, run.ticket.id, reply.messageId);
  run.ticket = await getTicketSummary(run.db, run.workspaceId, run.ticket.id);
  run.changed = true;
}

/** Sends a saved reply to the customer as the workspace, and counts it as a use. */
async function sendSavedReply(run: Run, rule: AutomationRule, savedReplyId: Id): Promise<void> {
  const savedReply = await findLiveSavedReply(run.db, run.workspaceId, savedReplyId);
  if (!savedReply) {
    return;
  }
  const countUse = run.db
    .update(savedReplies)
    .set({ usageCount: sql`${savedReplies.usageCount} + 1` })
    .where(eq(savedReplies.id, savedReplyId));
  await sendWorkspaceReply(run, rule.id, savedReply.body, [countUse]);
}

async function apply(run: Run, rule: AutomationRule, action: AutomationAction): Promise<void> {
  if (action.kind === "assign") {
    await assign(run, rule, action.to);
  }
  if (action.kind === "addTag") {
    await addTag(run, rule, action.tagId);
  }
  if (action.kind === "setPriority" && run.ticket.priority !== action.priority) {
    await change(run, rule, { priority: action.priority });
  }
  if (action.kind === "setStatus" && run.ticket.status !== action.status) {
    await change(run, rule, { status: action.status });
  }
  if (action.kind === "sendSavedReply") {
    await sendSavedReply(run, rule, action.savedReplyId);
  }
}

async function countRun(run: Run, rule: AutomationRule): Promise<void> {
  await run.db
    .update(automationRules)
    .set({ lastRunAt: isoTime(run.now), runCount: sql`${automationRules.runCount} + 1` })
    .where(eq(automationRules.id, rule.id));
}

// ---------- The out-of-hours reply ----------

async function sendAwayReply(run: Run): Promise<void> {
  const awayReply = run.hours.awayReply;
  if (!awayReply.enabled || isOpenAt(run.hours, run.now)) {
    return;
  }
  if (run.ticket.channel === "email" && !awayReply.answersEmail) {
    return;
  }
  // Someone is there to answer the chat, whatever the hours say.
  if (run.ticket.channel === "chat" && (await someoneIsOnline(run.db, run.workspaceId))) {
    return;
  }
  await sendWorkspaceReply(run, AUTOMATION_AUTHOR_ID, awayReply.body, []);
}

// ---------- The run ----------

async function startRun(env: Env, db: Db, workspaceId: Id, ticket: TicketSummary, now: Date): Promise<Run | null> {
  const workspaceRow = await db.query.workspaces.findFirst({ where: eq(workspaces.id, workspaceId) });
  const customer = await db.query.customers.findFirst({ where: and(eq(customers.workspaceId, workspaceId), eq(customers.id, ticket.customerId)) });
  if (!workspaceRow || !customer) {
    return null;
  }
  const workspace = toWorkspace(workspaceRow);
  return {
    env,
    db,
    workspaceId,
    workspaceName: workspace.name,
    hours: await getBusinessHours(db, workspace),
    now,
    ticket,
    customerEmail: customer.email.toLowerCase(),
    changed: false,
  };
}

async function rulesFor(db: Db, workspaceId: Id, trigger: AutomationTrigger): Promise<AutomationRule[]> {
  const rows = await db
    .select()
    .from(automationRules)
    .where(
      and(
        eq(automationRules.workspaceId, workspaceId),
        eq(automationRules.trigger, trigger),
        eq(automationRules.enabled, true),
        isNull(automationRules.trashedAt),
      ),
    )
    .orderBy(asc(automationRules.position));
  return rows.map(toAutomationRule);
}

export async function runAutomationRules(env: Env, db: Db, workspaceId: Id, trigger: AutomationTrigger, ticketId: Id, now: Date): Promise<void> {
  const ticket = await getTicketSummary(db, workspaceId, ticketId);
  // A ticket in Trash, or merged into another, takes no more changes.
  if (ticket.trashedAt !== null || ticket.mergedInto !== null) {
    return;
  }
  const run = await startRun(env, db, workspaceId, ticket, now);
  if (!run) {
    return;
  }
  if (trigger === "conversation_created") {
    await sendAwayReply(run);
  }
  for (const rule of await rulesFor(db, workspaceId, trigger)) {
    if (!matchesAll(run, rule)) {
      continue;
    }
    for (const action of rule.actions) {
      await apply(run, rule, action);
    }
    await countRun(run, rule);
  }
  // changeTicket tells the dashboards about its own changes; replies and thread events need it too.
  if (run.changed) {
    await publishLiveEvent(env, workspaceId, { type: "ticket_changed", ticketId });
  }
}
