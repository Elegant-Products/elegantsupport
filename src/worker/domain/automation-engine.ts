import { and, asc, eq, isNull, sql } from "drizzle-orm";
import { isOpenAt } from "../../shared/business-hours";
import type {
  Assignee,
  AutomationAction,
  AutomationAssignee,
  AutomationCondition,
  AutomationRule,
  AutomationTrigger,
  BusinessHours,
  Id,
  TicketSummary,
} from "../../shared/types";
import { runTogether, type Db, type Statement } from "../db/client";
import { automationRules, customers, savedReplies, tickets, ticketTags, workspaces } from "../db/schema";
import { emitWebhookEvent } from "../hooks/automations";
import { sendReplyEmail } from "../hooks/email";
import { notifyAgent, publishLiveEvent } from "../hooks/realtime";
import { isoTime } from "../lib/time";
import { findAvailableAgent, findLiveSavedReply, isLiveTag, toAutomationRule } from "./automation-records";
import { getBusinessHours } from "./business-hours";
import { takeNextTurn, type TeamMember } from "./round-robin";
import { addEvent } from "./thread";
import { getTicketSummary } from "./ticket-records";
import { conversationEventData } from "./webhook-payloads";
import { toWorkspace } from "./workspace";
import { addWorkspaceReply } from "./workspace-replies";

/**
 * The automation engine, with the mock's rules (src/web/api/mock/automation-engine.ts):
 *
 * - A new conversation from email or the widget's form while the team is closed gets
 *   the out-of-hours reply first. A live chat has its own away message.
 * - Rules run top to bottom. Each rule sees what the rules above it did (a tag one
 *   added, say), but what a rule does never starts another run: a rule that changes
 *   the status doesn't set off "status changed" rules.
 * - An action whose teammate, team, tag or saved reply has gone since the rule was
 *   saved is skipped.
 *
 * Every change lands in one batch; then the replies are emailed, open dashboards
 * hear about it, a newly assigned teammate is notified and webhooks are queued.
 */

/** Who the thread says sent the out-of-hours reply (and auto-close's events). */
const AUTOMATION_AUTHOR_ID = "automation";

/** One run of the rules over one ticket. `ticket` is a working copy that the actions change as they go. */
interface Run {
  env: Env;
  db: Db;
  workspaceId: Id;
  workspaceName: string;
  hours: BusinessHours;
  now: Date;
  ticket: TicketSummary;
  customerEmail: string;
  statements: Statement[];
  /** Replies to email once everything has landed. */
  replyIds: Id[];
  addedTagIds: Id[];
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
  run.ticket.assignee = { kind: "agent", agentId: agent.id };
  const event = { ticketId: run.ticket.id, event: "assignedByRule" as const, authorId: rule.id, authorName: rule.name, detail: firstName(agent.name) };
  run.statements.push(...addEvent(run.db, run.workspaceId, event, run.now));
}

async function addTag(run: Run, tagId: Id): Promise<void> {
  if (run.ticket.tagIds.includes(tagId) || !(await isLiveTag(run.db, run.workspaceId, tagId))) {
    return;
  }
  run.ticket.tagIds = [...run.ticket.tagIds, tagId];
  run.addedTagIds.push(tagId);
}

/** Sends a saved reply to the customer as the workspace, and counts it as a use. */
async function sendSavedReply(run: Run, rule: AutomationRule, savedReplyId: Id): Promise<void> {
  const savedReply = await findLiveSavedReply(run.db, run.workspaceId, savedReplyId);
  if (!savedReply) {
    return;
  }
  const reply = addWorkspaceReply(
    run.db,
    run.workspaceId,
    { ticketId: run.ticket.id, authorId: rule.id, authorName: run.workspaceName, body: savedReply.body },
    run.now,
  );
  run.statements.push(...reply.statements);
  run.statements.push(
    run.db
      .update(savedReplies)
      .set({ usageCount: sql`${savedReplies.usageCount} + 1` })
      .where(eq(savedReplies.id, savedReplyId)),
  );
  run.replyIds.push(reply.messageId);
}

async function apply(run: Run, rule: AutomationRule, action: AutomationAction): Promise<void> {
  if (action.kind === "assign") {
    await assign(run, rule, action.to);
  }
  if (action.kind === "addTag") {
    await addTag(run, action.tagId);
  }
  if (action.kind === "setPriority") {
    run.ticket.priority = action.priority;
  }
  if (action.kind === "setStatus") {
    run.ticket.status = action.status;
  }
  if (action.kind === "sendSavedReply") {
    await sendSavedReply(run, rule, action.savedReplyId);
  }
}

function countRun(run: Run, rule: AutomationRule): void {
  run.statements.push(
    run.db
      .update(automationRules)
      .set({ lastRunAt: isoTime(run.now), runCount: sql`${automationRules.runCount} + 1` })
      .where(eq(automationRules.id, rule.id)),
  );
}

// ---------- The out-of-hours reply ----------

function sendAwayReply(run: Run): void {
  const awayReply = run.hours.awayReply;
  if (!awayReply.enabled || run.ticket.channel === "chat" || isOpenAt(run.hours, run.now)) {
    return;
  }
  const reply = addWorkspaceReply(
    run.db,
    run.workspaceId,
    { ticketId: run.ticket.id, authorId: AUTOMATION_AUTHOR_ID, authorName: run.workspaceName, body: awayReply.body },
    run.now,
  );
  run.statements.push(...reply.statements);
  run.replyIds.push(reply.messageId);
}

// ---------- Saving and telling others ----------

function sameAssignee(a: Assignee, b: Assignee): boolean {
  if (a.kind === "agent" && b.kind === "agent") {
    return a.agentId === b.agentId;
  }
  return a.kind === b.kind;
}

/** The ticket's own columns the rules changed. A closed ticket has nothing to come back for, so closing ends a snooze. */
function saveTicketChanges(run: Run, before: TicketSummary): void {
  const after = run.ticket;
  const columns: Partial<typeof tickets.$inferInsert> = {};
  if (after.status !== before.status) {
    columns.status = after.status;
  }
  if (after.status === "closed" && before.status !== "closed") {
    columns.snoozedUntil = null;
  }
  if (after.priority !== before.priority) {
    columns.priority = after.priority;
  }
  if (!sameAssignee(after.assignee, before.assignee) && after.assignee.kind === "agent") {
    columns.assigneeKind = "agent";
    columns.assigneeAgentId = after.assignee.agentId;
  }
  if (Object.keys(columns).length > 0) {
    run.statements.push(
      run.db
        .update(tickets)
        .set(columns)
        .where(and(eq(tickets.workspaceId, run.workspaceId), eq(tickets.id, after.id))),
    );
  }
  for (const tagId of run.addedTagIds) {
    run.statements.push(run.db.insert(ticketTags).values({ workspaceId: run.workspaceId, ticketId: after.id, tagId }).onConflictDoNothing());
  }
}

async function emitTicketWebhook(
  run: Run,
  event: "conversation.assigned" | "conversation.tag_added" | "conversation.status_changed",
  extra: Record<string, unknown>,
) {
  const data = await conversationEventData(run.db, run.workspaceId, run.ticket.id, extra);
  if (data) {
    await emitWebhookEvent(run.env, run.db, run.workspaceId, event, data);
  }
}

async function tellOthers(run: Run, before: TicketSummary): Promise<void> {
  const after = run.ticket;
  for (const messageId of run.replyIds) {
    await sendReplyEmail(run.env, run.db, run.workspaceId, after.id, messageId);
  }
  await publishLiveEvent(run.env, run.workspaceId, { type: "ticket_changed", ticketId: after.id });
  if (!sameAssignee(after.assignee, before.assignee) && after.assignee.kind === "agent") {
    await notifyAgent(run.env, run.db, run.workspaceId, {
      agentId: after.assignee.agentId,
      kind: "ticket_assigned",
      ticketId: after.id,
      title: "An automation rule assigned you a ticket",
      body: after.subject,
    });
    await emitTicketWebhook(run, "conversation.assigned", { assignee: after.assignee });
  }
  for (const tagId of run.addedTagIds) {
    await emitTicketWebhook(run, "conversation.tag_added", { tagId });
  }
  if (after.status !== before.status) {
    await emitTicketWebhook(run, "conversation.status_changed", { change: { from: before.status, to: after.status } });
  }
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
    ticket: structuredClone(ticket),
    customerEmail: customer.email.toLowerCase(),
    statements: [],
    replyIds: [],
    addedTagIds: [],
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
  const before = await getTicketSummary(db, workspaceId, ticketId);
  if (before.trashedAt !== null) {
    return;
  }
  const run = await startRun(env, db, workspaceId, before, now);
  if (!run) {
    return;
  }
  if (trigger === "conversation_created") {
    sendAwayReply(run);
  }
  for (const rule of await rulesFor(db, workspaceId, trigger)) {
    if (!matchesAll(run, rule)) {
      continue;
    }
    for (const action of rule.actions) {
      await apply(run, rule, action);
    }
    countRun(run, rule);
  }
  saveTicketChanges(run, before);
  if (run.statements.length === 0) {
    return;
  }
  await runTogether(db, run.statements);
  await tellOthers(run, before);
}
