import { and, eq, isNull } from "drizzle-orm";
import type { AutomationRule, Id } from "../../shared/types";
import type { Db } from "../db/client";
import { agents, automationRules, mailboxes, savedReplies, tags, teams, users } from "../db/schema";

/**
 * Automation rules as the API returns them, and the lookups that check what a rule
 * points at (a teammate, a team, a tag, a mailbox, a saved reply) is still there.
 * The rule editor and the engine both use these, so "still there" means one thing.
 */

type RuleRow = typeof automationRules.$inferSelect;

export function toAutomationRule(row: RuleRow): AutomationRule {
  return {
    id: row.id,
    name: row.name,
    enabled: row.enabled,
    trigger: row.trigger,
    conditions: row.conditions,
    actions: row.actions,
    lastRunAt: row.lastRunAt,
    runCount: row.runCount,
    trashedAt: row.trashedAt,
  };
}

export async function mailboxExists(db: Db, workspaceId: Id, mailboxId: Id): Promise<boolean> {
  const mailbox = await db.query.mailboxes.findFirst({ where: and(eq(mailboxes.workspaceId, workspaceId), eq(mailboxes.id, mailboxId)) });
  return mailbox !== undefined;
}

export async function isLiveTag(db: Db, workspaceId: Id, tagId: Id): Promise<boolean> {
  const tag = await db.query.tags.findFirst({ where: and(eq(tags.workspaceId, workspaceId), eq(tags.id, tagId), isNull(tags.trashedAt)) });
  return tag !== undefined;
}

export async function isLiveTeam(db: Db, workspaceId: Id, teamId: Id): Promise<boolean> {
  const team = await db.query.teams.findFirst({ where: and(eq(teams.workspaceId, workspaceId), eq(teams.id, teamId), isNull(teams.trashedAt)) });
  return team !== undefined;
}

/** An agent who can take conversations: active (not still invited) and not in Trash. Null otherwise. */
export async function findAvailableAgent(db: Db, workspaceId: Id, agentId: Id): Promise<{ id: Id; name: string } | null> {
  const [agent] = await db
    .select({ id: agents.id, name: users.name })
    .from(agents)
    .innerJoin(users, eq(users.id, agents.userId))
    .where(and(eq(agents.workspaceId, workspaceId), eq(agents.id, agentId), eq(agents.status, "active"), isNull(agents.trashedAt)))
    .limit(1);
  return agent ?? null;
}

export async function isLiveAgent(db: Db, workspaceId: Id, agentId: Id): Promise<boolean> {
  const agent = await db.query.agents.findFirst({ where: and(eq(agents.workspaceId, workspaceId), eq(agents.id, agentId), isNull(agents.trashedAt)) });
  return agent !== undefined;
}

export async function findLiveSavedReply(db: Db, workspaceId: Id, savedReplyId: Id) {
  return db.query.savedReplies.findFirst({
    where: and(eq(savedReplies.workspaceId, workspaceId), eq(savedReplies.id, savedReplyId), isNull(savedReplies.trashedAt)),
  });
}
