import type { Agent, AutomationAction, AutomationAssignee, AutomationCondition, AutomationRule, AutomationTrigger, Ticket } from "../../../shared/types";
import { isOpenAt } from "../../../shared/business-hours";
import { firstName } from "../../lib/format";
import { automationStore } from "./automations-store";
import { appendMessage, store } from "./store";

/**
 * Runs automations on a conversation, the way the Worker will. Called when a
 * customer starts a conversation, when a customer replies, and when a
 * ticket's status changes. What rules do never starts other rules, so two
 * rules can't set each other off.
 */

/** Who the thread says sent auto-close's events and the out-of-hours reply. */
const AUTOMATION_AUTHOR_ID = "automation";

function isOpenNow(): boolean {
  return isOpenAt(automationStore.businessHours, new Date());
}

function customerEmail(ticket: Ticket): string {
  const customer = store.customers.find((candidate) => candidate.id === ticket.customerId);
  return customer ? customer.email.toLowerCase() : "";
}

function matches(condition: AutomationCondition, ticket: Ticket): boolean {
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
    return customerEmail(ticket).endsWith(`@${domain}`);
  }
  return isOpenNow() === condition.open;
}

function matchesAll(rule: AutomationRule, ticket: Ticket): boolean {
  return rule.conditions.every((condition) => matches(condition, ticket));
}

function canTakeConversations(agent: Agent): boolean {
  return agent.status === "active" && agent.trashedAt === null;
}

/** The team member after the one who got the team's last conversation, skipping anyone invited or in Trash. */
function nextInTurn(teamId: string): Agent | null {
  const team = store.teams.find((candidate) => candidate.id === teamId && candidate.trashedAt === null);
  if (!team) {
    return null;
  }
  const members: Agent[] = [];
  for (const memberId of team.memberIds) {
    const agent = store.agents.find((candidate) => candidate.id === memberId);
    if (agent && canTakeConversations(agent)) {
      members.push(agent);
    }
  }
  if (members.length === 0) {
    return null;
  }
  const lastIndex = members.findIndex((member) => member.id === automationStore.lastRoundRobinAgent.get(teamId));
  const next = members[(lastIndex + 1) % members.length];
  automationStore.lastRoundRobinAgent.set(teamId, next.id);
  return next;
}

function assigneeFor(to: AutomationAssignee): Agent | null {
  if (to.kind === "team") {
    return nextInTurn(to.teamId);
  }
  const agent = store.agents.find((candidate) => candidate.id === to.agentId);
  if (agent && canTakeConversations(agent)) {
    return agent;
  }
  return null;
}

/** Assigns the ticket and says so in the thread: "Assigned by rule: Billing to Mei". */
function assign(rule: AutomationRule, ticket: Ticket, to: AutomationAssignee): void {
  const agent = assigneeFor(to);
  if (!agent) {
    return;
  }
  ticket.assignee = { kind: "agent", agentId: agent.id };
  const event = appendMessage(ticket, { kind: "event", authorId: rule.id, authorName: rule.name, body: "", event: "assignedByRule" });
  event.eventDetail = firstName(agent.name);
}

function addTag(ticket: Ticket, tagId: string): void {
  const tag = store.tags.find((candidate) => candidate.id === tagId && candidate.trashedAt === null);
  if (tag && !ticket.tagIds.includes(tagId)) {
    ticket.tagIds = [...ticket.tagIds, tagId];
  }
}

/** Sends a saved reply to the customer as the workspace, and counts it as a use. */
function sendSavedReply(rule: AutomationRule, ticket: Ticket, savedReplyId: string): void {
  const savedReply = store.savedReplies.find((candidate) => candidate.id === savedReplyId && candidate.trashedAt === null);
  if (!savedReply) {
    return;
  }
  appendMessage(ticket, { kind: "reply", authorId: rule.id, authorName: store.workspace.name, body: savedReply.body, event: null });
  savedReply.usageCount += 1;
}

/** An action whose teammate, tag or saved reply has gone since the rule was saved is skipped. */
function apply(rule: AutomationRule, action: AutomationAction, ticket: Ticket): void {
  if (action.kind === "assign") {
    assign(rule, ticket, action.to);
  }
  if (action.kind === "addTag") {
    addTag(ticket, action.tagId);
  }
  if (action.kind === "setPriority") {
    ticket.priority = action.priority;
  }
  if (action.kind === "setStatus") {
    ticket.status = action.status;
  }
  if (action.kind === "sendSavedReply") {
    sendSavedReply(rule, ticket, action.savedReplyId);
  }
}

/** Customers who write in by the widget's form, or by email when answersEmail is on, get the out-of-hours reply while the team is closed. A live chat has its own away message. */
function sendAwayReply(ticket: Ticket): void {
  const awayReply = automationStore.businessHours.awayReply;
  if (!awayReply.enabled || ticket.channel === "chat" || isOpenNow()) {
    return;
  }
  if (ticket.channel === "email" && !awayReply.answersEmail) {
    return;
  }
  appendMessage(ticket, { kind: "reply", authorId: AUTOMATION_AUTHOR_ID, authorName: store.workspace.name, body: awayReply.body, event: null });
}

export function runAutomations(trigger: AutomationTrigger, ticket: Ticket): void {
  if (ticket.trashedAt !== null) {
    return;
  }
  if (trigger === "conversation_created") {
    sendAwayReply(ticket);
  }
  for (const rule of automationStore.rules) {
    const applies = rule.enabled && rule.trashedAt === null && rule.trigger === trigger;
    if (!applies || !matchesAll(rule, ticket)) {
      continue;
    }
    for (const action of rule.actions) {
      apply(rule, action, ticket);
    }
    rule.lastRunAt = new Date().toISOString();
    rule.runCount += 1;
  }
}
