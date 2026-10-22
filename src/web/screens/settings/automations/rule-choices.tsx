import type { TFunction } from "i18next";
import { UsersRound } from "lucide-react";
import type {
  AutomationAction,
  AutomationActionKind,
  AutomationAssignee,
  AutomationCondition,
  AutomationConditionKind,
  AutomationTrigger,
  TicketChannel,
} from "../../../../shared/types";
import { Avatar } from "../../../components/badges";
import { agentAvatar } from "../../../lib/agent-avatar";
import type { SelectOption } from "../../../components/select";
import type { RuleLookups } from "./rule-lookups";

/** The rule editor's dropdown options, the blank each new condition or action starts from, and what each one is missing. */

const TRIGGERS: AutomationTrigger[] = ["conversation_created", "customer_replied", "status_changed"];
const CONDITION_KINDS: AutomationConditionKind[] = ["mailbox", "channel", "tag", "subjectContains", "emailDomain", "businessHours"];
const ACTION_KINDS: AutomationActionKind[] = ["assign", "addTag", "setPriority", "setStatus", "sendSavedReply"];
const CHANNELS: TicketChannel[] = ["email", "widget", "chat"];

/** "acme.com", optionally written "@acme.com". */
const DOMAIN_PATTERN = /^@?[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/i;

export function triggerOptions(t: TFunction): SelectOption<AutomationTrigger>[] {
  return TRIGGERS.map((trigger) => ({ value: trigger, label: t(`automations:triggers.${trigger}.label`) }));
}

export function conditionKindOptions(t: TFunction): SelectOption<AutomationConditionKind>[] {
  return CONDITION_KINDS.map((kind) => ({ value: kind, label: t(`automations:conditions.${kind}.label`) }));
}

export function actionKindOptions(t: TFunction): SelectOption<AutomationActionKind>[] {
  return ACTION_KINDS.map((kind) => ({ value: kind, label: t(`automations:actions.${kind}.label`) }));
}

export function channelOptions(t: TFunction): SelectOption<TicketChannel>[] {
  return CHANNELS.map((channel) => ({ value: channel, label: t(`inbox:channels.${channel}`) }));
}

export function businessHoursOptions(t: TFunction): SelectOption<"open" | "closed">[] {
  return [
    { value: "open", label: t("automations:conditions.businessHours.open") },
    { value: "closed", label: t("automations:conditions.businessHours.closed") },
  ];
}

export function namedOptions(records: Array<{ id: string; name: string }>): SelectOption[] {
  return records.map((record) => ({ value: record.id, label: record.name }));
}

/** The Assign dropdown's value: "agent:<id>" or "team:<id>". */
export function assigneeValue(to: AutomationAssignee): string {
  if (to.kind === "agent") {
    return `agent:${to.agentId}`;
  }
  return `team:${to.teamId}`;
}

export function assigneeFromValue(value: string): AutomationAssignee {
  const [kind, id] = value.split(":");
  if (kind === "team") {
    return { kind: "team", teamId: id };
  }
  return { kind: "agent", agentId: id };
}

/** Active teammates, then each team, whose members take turns. */
export function assigneeOptions(lookups: RuleLookups, t: TFunction): SelectOption[] {
  const options: SelectOption[] = [];
  for (const agent of lookups.agents) {
    if (agent.status === "active") {
      options.push({ value: `agent:${agent.id}`, label: agent.name, icon: <Avatar {...agentAvatar(agent)} size={20} /> });
    }
  }
  for (const team of lookups.teams) {
    options.push({
      value: `team:${team.id}`,
      label: t("automations:actions.assign.team", { name: team.name }),
      description: t("automations:actions.assign.teamHint"),
      icon: <UsersRound className="size-4" />,
    });
  }
  return options;
}

export function blankCondition(kind: AutomationConditionKind): AutomationCondition {
  if (kind === "mailbox") {
    return { kind, mailboxId: "" };
  }
  if (kind === "channel") {
    return { kind, channel: "email" };
  }
  if (kind === "tag") {
    return { kind, tagId: "" };
  }
  if (kind === "subjectContains") {
    return { kind, text: "" };
  }
  if (kind === "emailDomain") {
    return { kind, domain: "" };
  }
  return { kind, open: false };
}

export function blankAction(kind: AutomationActionKind): AutomationAction {
  if (kind === "assign") {
    return { kind, to: { kind: "agent", agentId: "" } };
  }
  if (kind === "addTag") {
    return { kind, tagId: "" };
  }
  if (kind === "setPriority") {
    return { kind, priority: "high" };
  }
  if (kind === "setStatus") {
    return { kind, status: "pending" };
  }
  return { kind, savedReplyId: "" };
}

function isListed(options: SelectOption[], value: string): boolean {
  return options.some((option) => option.value === value);
}

/** What a condition still needs, or null when it's ready. A choice that was deleted counts as missing. */
export function conditionProblem(condition: AutomationCondition, lookups: RuleLookups, t: TFunction): string | null {
  if (condition.kind === "mailbox" && !isListed(namedOptions(lookups.mailboxes), condition.mailboxId)) {
    return t("automations:problems.mailbox");
  }
  if (condition.kind === "tag" && !isListed(namedOptions(lookups.tags), condition.tagId)) {
    return t("automations:problems.tag");
  }
  if (condition.kind === "subjectContains" && condition.text.trim() === "") {
    return t("automations:problems.subject");
  }
  if (condition.kind === "emailDomain" && !DOMAIN_PATTERN.test(condition.domain.trim())) {
    return t("automations:problems.domain");
  }
  return null;
}

/** What an action still needs, or null when it's ready. */
export function actionProblem(action: AutomationAction, lookups: RuleLookups, t: TFunction): string | null {
  if (action.kind === "assign" && !isListed(assigneeOptions(lookups, t), assigneeValue(action.to))) {
    return t("automations:problems.assignee");
  }
  if (action.kind === "addTag" && !isListed(namedOptions(lookups.tags), action.tagId)) {
    return t("automations:problems.tag");
  }
  if (action.kind === "sendSavedReply" && !isListed(namedOptions(lookups.savedReplies), action.savedReplyId)) {
    return t("automations:problems.savedReply");
  }
  return null;
}
