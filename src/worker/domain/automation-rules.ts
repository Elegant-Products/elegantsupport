import { and, asc, eq, isNotNull, isNull, max } from "drizzle-orm";
import type { AutomationAction, AutomationCondition, AutomationRule, AutomationRuleInput, Id } from "../../shared/types";
import { runTogether, type Db, type Statement } from "../db/client";
import { automationRules } from "../db/schema";
import { notFound, RequestError } from "../lib/errors";
import { newId } from "../lib/ids";
import { isLiveAgent, isLiveTag, isLiveTeam, findLiveSavedReply, mailboxExists, toAutomationRule } from "./automation-records";

/** Listing, saving and ordering automation rules, checked the way the mock checks them. Rules go to Trash through the Trash calls. */

function invalid(message: string): never {
  throw new RequestError(422, message);
}

async function checkCondition(db: Db, workspaceId: Id, condition: AutomationCondition): Promise<void> {
  if (condition.kind === "mailbox" && !(await mailboxExists(db, workspaceId, condition.mailboxId))) {
    invalid("A condition names a mailbox that no longer exists. Pick another one.");
  }
  if (condition.kind === "tag" && !(await isLiveTag(db, workspaceId, condition.tagId))) {
    invalid("A condition names a tag that was deleted. Pick another one.");
  }
  if (condition.kind === "subjectContains" && condition.text.trim() === "") {
    invalid("Type the words the subject should contain.");
  }
  if (condition.kind === "emailDomain" && condition.domain.trim() === "") {
    invalid("Type the email domain, like acme.com.");
  }
}

async function checkAction(db: Db, workspaceId: Id, action: AutomationAction): Promise<void> {
  if (action.kind === "assign" && action.to.kind === "agent" && !(await isLiveAgent(db, workspaceId, action.to.agentId))) {
    invalid("An action assigns to a teammate who was removed. Pick someone else.");
  }
  if (action.kind === "assign" && action.to.kind === "team" && !(await isLiveTeam(db, workspaceId, action.to.teamId))) {
    invalid("An action assigns to a team that was deleted. Pick another one.");
  }
  if (action.kind === "addTag" && !(await isLiveTag(db, workspaceId, action.tagId))) {
    invalid("An action adds a tag that was deleted. Pick another one.");
  }
  if (action.kind === "sendSavedReply" && !(await findLiveSavedReply(db, workspaceId, action.savedReplyId))) {
    invalid("An action sends a saved reply that was deleted. Pick another one.");
  }
}

/** Rule names are unique, Trash included, so restoring a rule never makes a second "Billing". */
async function checkNameIsFree(db: Db, workspaceId: Id, name: string, ownId: Id | undefined): Promise<void> {
  const rules = await db.select().from(automationRules).where(eq(automationRules.workspaceId, workspaceId));
  const lowerName = name.toLowerCase();
  for (const rule of rules) {
    if (rule.id === ownId || rule.name.toLowerCase() !== lowerName) {
      continue;
    }
    if (rule.trashedAt !== null) {
      throw new RequestError(409, `A rule called ${rule.name} is in Trash. Restore it from Trash instead.`);
    }
    throw new RequestError(409, `You already have a rule called ${name}. Choose another name.`);
  }
}

async function checkInput(db: Db, workspaceId: Id, input: AutomationRuleInput): Promise<void> {
  const name = input.name.trim();
  if (name === "") {
    invalid("Name the rule.");
  }
  await checkNameIsFree(db, workspaceId, name, input.id);
  if (input.actions.length === 0) {
    invalid("Add at least one action, so the rule does something.");
  }
  for (const condition of input.conditions) {
    await checkCondition(db, workspaceId, condition);
  }
  for (const action of input.actions) {
    await checkAction(db, workspaceId, action);
  }
}

async function findRuleRow(db: Db, workspaceId: Id, ruleId: Id) {
  const row = await db.query.automationRules.findFirst({ where: and(eq(automationRules.workspaceId, workspaceId), eq(automationRules.id, ruleId)) });
  if (!row) {
    throw notFound("rule");
  }
  return row;
}

/** Every rule not in Trash, in the order they run. */
export async function listAutomationRules(db: Db, workspaceId: Id): Promise<AutomationRule[]> {
  const rows = await db
    .select()
    .from(automationRules)
    .where(and(eq(automationRules.workspaceId, workspaceId), isNull(automationRules.trashedAt)))
    .orderBy(asc(automationRules.position));
  return rows.map(toAutomationRule);
}

async function nextPosition(db: Db, workspaceId: Id): Promise<number> {
  const [row] = await db
    .select({ highest: max(automationRules.position) })
    .from(automationRules)
    .where(eq(automationRules.workspaceId, workspaceId));
  if (!row || row.highest === null) {
    return 0;
  }
  return row.highest + 1;
}

/** Creates a rule at the bottom of the list, or changes the rule with `input.id`. */
export async function saveAutomationRule(db: Db, workspaceId: Id, input: AutomationRuleInput): Promise<AutomationRule> {
  await checkInput(db, workspaceId, input);
  const fields = {
    name: input.name.trim(),
    enabled: input.enabled,
    trigger: input.trigger,
    conditions: input.conditions,
    actions: input.actions,
  };
  if (input.id) {
    await findRuleRow(db, workspaceId, input.id);
    const [updated] = await db
      .update(automationRules)
      .set(fields)
      .where(and(eq(automationRules.workspaceId, workspaceId), eq(automationRules.id, input.id)))
      .returning();
    return toAutomationRule(updated);
  }
  const [created] = await db
    .insert(automationRules)
    .values({ id: newId("ar"), workspaceId, ...fields, position: await nextPosition(db, workspaceId), lastRunAt: null, runCount: 0, trashedAt: null })
    .returning();
  return toAutomationRule(created);
}

function sameRules(ruleIds: Id[], live: AutomationRule[]): boolean {
  const asked = new Set(ruleIds);
  return asked.size === ruleIds.length && ruleIds.length === live.length && live.every((rule) => asked.has(rule.id));
}

/** Puts the rules in this order. Rules in Trash go after them, so a restored rule comes back at the bottom. */
export async function reorderAutomationRules(db: Db, workspaceId: Id, ruleIds: Id[]): Promise<AutomationRule[]> {
  const live = await listAutomationRules(db, workspaceId);
  if (!sameRules(ruleIds, live)) {
    throw new RequestError(409, "The rules changed while you were ordering them. Reload the page and try again.");
  }
  const trashed = await db
    .select({ id: automationRules.id })
    .from(automationRules)
    .where(and(eq(automationRules.workspaceId, workspaceId), isNotNull(automationRules.trashedAt)))
    .orderBy(asc(automationRules.position));
  const order = [...ruleIds];
  for (const rule of trashed) {
    order.push(rule.id);
  }
  const statements: Statement[] = [];
  for (let position = 0; position < order.length; position += 1) {
    const ruleId = order[position];
    statements.push(
      db
        .update(automationRules)
        .set({ position })
        .where(and(eq(automationRules.workspaceId, workspaceId), eq(automationRules.id, ruleId))),
    );
  }
  await runTogether(db, statements);
  return listAutomationRules(db, workspaceId);
}
