import type { AutomationAction, AutomationCondition, AutomationRule, Id } from "../../../shared/types";
import { ApiError, type AutomationRuleInput } from "../client";
import { checkNameIsFree } from "./names";
import { newId, notFound, store } from "./store";
import { automationStore } from "./automations-store";
import { notTrashed, registerMockTrashKind } from "./trash";

/** Saving, ordering and trashing automation rules, checked the way the Worker will check them. */

function invalid(message: string): never {
  throw new ApiError(message, 422);
}

/** True when a record with this id exists and isn't in Trash. */
function isLive(records: Array<{ id: Id; trashedAt: string | null }>, id: Id): boolean {
  return records.some((record) => record.id === id && record.trashedAt === null);
}

function checkCondition(condition: AutomationCondition): void {
  if (condition.kind === "mailbox" && !store.mailboxes.some((mailbox) => mailbox.id === condition.mailboxId)) {
    invalid("A condition names a mailbox that no longer exists. Pick another one.");
  }
  if (condition.kind === "tag" && !isLive(store.tags, condition.tagId)) {
    invalid("A condition names a tag that was deleted. Pick another one.");
  }
  if (condition.kind === "subjectContains" && condition.text.trim() === "") {
    invalid("Type the words the subject should contain.");
  }
  if (condition.kind === "emailDomain" && condition.domain.trim() === "") {
    invalid("Type the email domain, like acme.com.");
  }
}

function checkAction(action: AutomationAction): void {
  if (action.kind === "assign" && action.to.kind === "agent" && !isLive(store.agents, action.to.agentId)) {
    invalid("An action assigns to a teammate who was removed. Pick someone else.");
  }
  if (action.kind === "assign" && action.to.kind === "team" && !isLive(store.teams, action.to.teamId)) {
    invalid("An action assigns to a team that was deleted. Pick another one.");
  }
  if (action.kind === "addTag" && !isLive(store.tags, action.tagId)) {
    invalid("An action adds a tag that was deleted. Pick another one.");
  }
  if (action.kind === "sendSavedReply" && !isLive(store.savedReplies, action.savedReplyId)) {
    invalid("An action sends a saved reply that was deleted. Pick another one.");
  }
}

function checkInput(input: AutomationRuleInput): void {
  if (input.name.trim() === "") {
    invalid("Name the rule.");
  }
  checkNameIsFree(automationStore.rules, input.name.trim(), input.id, "rule");
  if (input.actions.length === 0) {
    invalid("Add at least one action, so the rule does something.");
  }
  for (const condition of input.conditions) {
    checkCondition(condition);
  }
  for (const action of input.actions) {
    checkAction(action);
  }
}

function findRule(ruleId: Id): AutomationRule {
  return automationStore.rules.find((rule) => rule.id === ruleId) ?? notFound("rule");
}

export function listRules(): AutomationRule[] {
  return notTrashed(automationStore.rules);
}

export function saveRule(input: AutomationRuleInput): AutomationRule {
  checkInput(input);
  const fields = {
    name: input.name.trim(),
    enabled: input.enabled,
    trigger: input.trigger,
    conditions: input.conditions,
    actions: input.actions,
  };
  if (input.id) {
    const rule = findRule(input.id);
    Object.assign(rule, fields);
    return rule;
  }
  const rule: AutomationRule = { id: newId("ar"), ...fields, lastRunAt: null, runCount: 0, trashedAt: null };
  automationStore.rules = [...automationStore.rules, rule];
  return rule;
}

/** The rules in Trash keep their place after the ordered ones, so a restored rule comes back at the bottom. */
export function reorderRules(ruleIds: Id[]): AutomationRule[] {
  const live = listRules();
  const sameRules = ruleIds.length === live.length && live.every((rule) => ruleIds.includes(rule.id));
  if (!sameRules) {
    throw new ApiError("The rules changed while you were ordering them. Reload the page and try again.", 409);
  }
  const ordered: AutomationRule[] = [];
  for (const ruleId of ruleIds) {
    ordered.push(findRule(ruleId));
  }
  const trashed = automationStore.rules.filter((rule) => rule.trashedAt !== null);
  automationStore.rules = [...ordered, ...trashed];
  return ordered;
}

export function registerAutomationRuleTrashKind(): void {
  registerMockTrashKind("automationRule", {
    records: () => automationStore.rules,
    deleteForever: (rule) => {
      automationStore.rules = automationStore.rules.filter((candidate) => candidate.id !== rule.id);
    },
  });
}
