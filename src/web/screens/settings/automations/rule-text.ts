import type { TFunction } from "i18next";
import type { AutomationAction, AutomationAssignee, AutomationCondition, AutomationRule } from "../../../../shared/types";
import { relativeTime } from "../../../lib/format";
import type { RuleLookups } from "./rule-lookups";

/**
 * A rule written out as a sentence, for the rule list:
 * "When a conversation is created, if mailbox is Billing and subject contains “invoice”, then assign to Mei Tanaka and set priority to Low."
 * Anything the rule names that has since been deleted reads as "a deleted …".
 */

function nameOf(records: Array<{ id: string; name: string }>, id: string, t: TFunction): string {
  const record = records.find((candidate) => candidate.id === id);
  if (record) {
    return record.name;
  }
  return t("automations:summary.deleted");
}

function conditionValue(condition: AutomationCondition, lookups: RuleLookups, t: TFunction): string {
  if (condition.kind === "mailbox") {
    return nameOf(lookups.mailboxes, condition.mailboxId, t);
  }
  if (condition.kind === "channel") {
    return t(`inbox:channels.${condition.channel}`);
  }
  if (condition.kind === "tag") {
    return nameOf(lookups.tags, condition.tagId, t);
  }
  if (condition.kind === "subjectContains") {
    return condition.text;
  }
  if (condition.kind === "emailDomain") {
    return condition.domain;
  }
  if (condition.open) {
    return t("automations:conditions.businessHours.open");
  }
  return t("automations:conditions.businessHours.closed");
}

export function conditionText(condition: AutomationCondition, lookups: RuleLookups, t: TFunction): string {
  return t(`automations:conditions.${condition.kind}.sentence`, { value: conditionValue(condition, lookups, t) });
}

function assigneeName(to: AutomationAssignee, lookups: RuleLookups, t: TFunction): string {
  if (to.kind === "agent") {
    return nameOf(lookups.agents, to.agentId, t);
  }
  return t("automations:actions.assign.team", { name: nameOf(lookups.teams, to.teamId, t) });
}

function actionValue(action: AutomationAction, lookups: RuleLookups, t: TFunction): string {
  if (action.kind === "assign") {
    return assigneeName(action.to, lookups, t);
  }
  if (action.kind === "addTag") {
    return nameOf(lookups.tags, action.tagId, t);
  }
  if (action.kind === "setPriority") {
    return t(`common:priority.${action.priority}`);
  }
  if (action.kind === "setStatus") {
    return t(`common:status.${action.status}`);
  }
  return nameOf(lookups.savedReplies, action.savedReplyId, t);
}

export function actionText(action: AutomationAction, lookups: RuleLookups, t: TFunction): string {
  return t(`automations:actions.${action.kind}.sentence`, { value: actionValue(action, lookups, t) });
}

/** "a, b and c". */
function joinWithAnd(parts: string[], t: TFunction): string {
  if (parts.length <= 1) {
    return parts.join("");
  }
  const allButLast = parts.slice(0, -1).join(", ");
  return t("automations:summary.and", { first: allButLast, last: parts[parts.length - 1] });
}

export function ruleSentence(rule: AutomationRule, lookups: RuleLookups, t: TFunction): string {
  const when = t(`automations:triggers.${rule.trigger}.sentence`);
  const actions: string[] = [];
  for (const action of rule.actions) {
    actions.push(actionText(action, lookups, t));
  }
  const then = joinWithAnd(actions, t);
  if (rule.conditions.length === 0) {
    return t("automations:summary.always", { when, then });
  }
  const conditions: string[] = [];
  for (const condition of rule.conditions) {
    conditions.push(conditionText(condition, lookups, t));
  }
  return t("automations:summary.withConditions", { when, conditions: joinWithAnd(conditions, t), then });
}

/** How often the rule ran, and when it last did. */
export function ruleRunStats(rule: AutomationRule, t: TFunction): string {
  if (rule.lastRunAt === null) {
    return t("automations:rules.neverRan");
  }
  return t("automations:rules.ran", { count: rule.runCount, when: relativeTime(rule.lastRunAt, t) });
}
