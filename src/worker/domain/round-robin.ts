import { and, asc, eq, isNull, sql } from "drizzle-orm";
import type { Id } from "../../shared/types";
import type { Db } from "../db/client";
import { agents, automationRoundRobin, teamMembers, teams, users } from "../db/schema";

/**
 * Round-robin: a rule that assigns to a team gives each conversation to the member
 * after the one who got the team's last one, in the order they joined the team,
 * skipping anyone invited or in Trash.
 */

export interface TeamMember {
  id: Id;
  name: string;
}

async function membersWhoCanTakeConversations(db: Db, workspaceId: Id, teamId: Id): Promise<TeamMember[]> {
  return db
    .select({ id: agents.id, name: users.name })
    .from(teamMembers)
    .innerJoin(teams, eq(teams.id, teamMembers.teamId))
    .innerJoin(agents, eq(agents.id, teamMembers.agentId))
    .innerJoin(users, eq(users.id, agents.userId))
    .where(
      and(
        eq(teamMembers.workspaceId, workspaceId),
        eq(teamMembers.teamId, teamId),
        isNull(teams.trashedAt),
        eq(agents.status, "active"),
        isNull(agents.trashedAt),
      ),
    )
    .orderBy(asc(sql`${teamMembers}.rowid`));
}

async function lastInTurn(db: Db, workspaceId: Id, teamId: Id): Promise<Id | null> {
  const row = await db.query.automationRoundRobin.findFirst({
    where: and(eq(automationRoundRobin.workspaceId, workspaceId), eq(automationRoundRobin.teamId, teamId)),
  });
  if (!row) {
    return null;
  }
  return row.lastAgentId;
}

/** The team member whose turn it is, and records that they had it. Null when nobody in the team can take a conversation. */
export async function takeNextTurn(db: Db, workspaceId: Id, teamId: Id): Promise<TeamMember | null> {
  const members = await membersWhoCanTakeConversations(db, workspaceId, teamId);
  if (members.length === 0) {
    return null;
  }
  const lastAgentId = await lastInTurn(db, workspaceId, teamId);
  const lastIndex = members.findIndex((member) => member.id === lastAgentId);
  const next = members[(lastIndex + 1) % members.length];
  await db
    .insert(automationRoundRobin)
    .values({ workspaceId, teamId, lastAgentId: next.id })
    .onConflictDoUpdate({ target: automationRoundRobin.teamId, set: { lastAgentId: next.id } });
  return next;
}
