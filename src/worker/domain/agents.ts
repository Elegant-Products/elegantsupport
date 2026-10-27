import { and, asc, count, eq, gt, isNull, sql } from "drizzle-orm";
import { OWNER_ROLE_ID } from "../../shared/roles";
import type { Agent, AgentStats, Id } from "../../shared/types";
import type { Db } from "../db/client";
import { agents, messages, teamMembers, teams, users } from "../db/schema";
import type { SignedInMember } from "../env";
import { notFound, RequestError } from "../lib/errors";
import { isoTime } from "../lib/time";
import { checkCanGiveRole, findActiveRole } from "./workspace";

/**
 * Agents as the API returns them. An Agent joins two rows: the person (users: name,
 * email, photo) and their place in this workspace (agents: role, status, availability).
 * Team ids and the last 30 days' stats are worked out from teams and messages.
 */

type AgentRow = typeof agents.$inferSelect;
type UserRow = typeof users.$inferSelect;

const STATS_DAYS = 30;
const DAY_MS = 24 * 60 * 60_000;

/** Team ids per agent; teams in Trash are left out. */
async function teamIdsByAgent(db: Db, workspaceId: Id): Promise<Map<Id, Id[]>> {
  const rows = await db
    .select({ agentId: teamMembers.agentId, teamId: teamMembers.teamId })
    .from(teamMembers)
    .innerJoin(teams, eq(teams.id, teamMembers.teamId))
    .where(and(eq(teamMembers.workspaceId, workspaceId), isNull(teams.trashedAt)));
  const byAgent = new Map<Id, Id[]>();
  for (const row of rows) {
    const teamIds = byAgent.get(row.agentId) ?? [];
    teamIds.push(row.teamId);
    byAgent.set(row.agentId, teamIds);
  }
  return byAgent;
}

/** Chats each agent joined since `since`. */
async function chatsJoinedByAgent(db: Db, workspaceId: Id, since: string): Promise<Map<Id, number>> {
  const rows = await db
    .select({ agentId: messages.authorId, chats: count() })
    .from(messages)
    .where(and(eq(messages.workspaceId, workspaceId), eq(messages.event, "joined"), gt(messages.createdAt, since)))
    .groupBy(messages.authorId);
  const byAgent = new Map<Id, number>();
  for (const row of rows) {
    byAgent.set(row.agentId, row.chats);
  }
  return byAgent;
}

/** For tickets created since `since`, how long the first reply took, averaged per agent who sent it. */
async function firstResponseMinutesByAgent(db: Db, workspaceId: Id, since: string): Promise<Map<Id, number>> {
  const rows = await db.all<{ agentId: string; minutes: number }>(sql`
    SELECT first_reply.author_id AS agentId,
           AVG((julianday(first_reply.created_at) - julianday(ticket.created_at)) * 1440) AS minutes
      FROM tickets AS ticket
      JOIN messages AS first_reply ON first_reply.id = (
        SELECT reply.id FROM messages AS reply
         WHERE reply.ticket_id = ticket.id AND reply.kind = 'reply'
         ORDER BY reply.created_at LIMIT 1)
     WHERE ticket.workspace_id = ${workspaceId} AND ticket.created_at > ${since}
     GROUP BY first_reply.author_id`);
  const byAgent = new Map<Id, number>();
  for (const row of rows) {
    byAgent.set(row.agentId, Math.round(row.minutes));
  }
  return byAgent;
}

function toAgent(agent: AgentRow, user: UserRow, teamIds: Id[], stats: AgentStats): Agent {
  return {
    id: agent.id,
    name: user.name,
    email: user.email,
    jobTitle: user.jobTitle,
    roleId: agent.roleId,
    status: agent.status,
    availability: agent.availability,
    avatarUrl: user.avatarUrl,
    teamIds,
    stats,
    trashedAt: agent.trashedAt,
  };
}

/** Agent rows (with their person) as the API returns them. */
export async function presentAgents(db: Db, workspaceId: Id, rows: Array<{ agent: AgentRow; user: UserRow }>, now: Date): Promise<Agent[]> {
  const since = isoTime(new Date(now.getTime() - STATS_DAYS * DAY_MS));
  const teamIds = await teamIdsByAgent(db, workspaceId);
  const chats = await chatsJoinedByAgent(db, workspaceId, since);
  const firstResponses = await firstResponseMinutesByAgent(db, workspaceId, since);
  const presented: Agent[] = [];
  for (const { agent, user } of rows) {
    const stats: AgentStats = {
      avgFirstResponseMinutes: firstResponses.get(agent.id) ?? null,
      chatsHandled: chats.get(agent.id) ?? 0,
    };
    presented.push(toAgent(agent, user, teamIds.get(agent.id) ?? [], stats));
  }
  return presented;
}

export async function getAgent(db: Db, workspaceId: Id, agentId: Id, now: Date): Promise<Agent> {
  const rows = await db
    .select({ agent: agents, user: users })
    .from(agents)
    .innerJoin(users, eq(users.id, agents.userId))
    .where(and(eq(agents.workspaceId, workspaceId), eq(agents.id, agentId)));
  if (rows.length === 0) {
    throw notFound("teammate");
  }
  const [agent] = await presentAgents(db, workspaceId, rows, now);
  return agent;
}

/** The team as People → Staff lists it: everyone not in Trash, invited people included, oldest member first. */
export async function listAgents(db: Db, member: SignedInMember, now: Date): Promise<Agent[]> {
  const workspaceId = member.workspace.id;
  const rows = await db
    .select({ agent: agents, user: users })
    .from(agents)
    .innerJoin(users, eq(users.id, agents.userId))
    .where(and(eq(agents.workspaceId, workspaceId), isNull(agents.trashedAt)))
    .orderBy(asc(agents.createdAt));
  return presentAgents(db, workspaceId, rows, now);
}

/** A teammate who isn't in Trash, with their name, or a 404. */
async function findTeammate(db: Db, workspaceId: Id, agentId: Id): Promise<{ agent: AgentRow; user: UserRow }> {
  const [row] = await db
    .select({ agent: agents, user: users })
    .from(agents)
    .innerJoin(users, eq(users.id, agents.userId))
    .where(and(eq(agents.workspaceId, workspaceId), eq(agents.id, agentId), isNull(agents.trashedAt)));
  if (!row) {
    throw notFound("teammate");
  }
  return row;
}

/** Nobody changes their own role, the owner keeps theirs, and nobody else can be made owner. */
function checkRoleCanChange(member: SignedInMember, teammate: { agent: AgentRow; user: UserRow }, roleId: Id): void {
  if (teammate.agent.id === member.agent.id) {
    throw new RequestError(409, "You can't change your own role. Ask another admin.");
  }
  if (teammate.agent.roleId === OWNER_ROLE_ID) {
    throw new RequestError(409, `${teammate.user.name} owns this workspace, so their role can't be changed.`);
  }
  if (roleId === OWNER_ROLE_ID) {
    throw new RequestError(409, "A workspace has one owner. Choose another role.");
  }
}

export async function updateAgentRole(db: Db, member: SignedInMember, agentId: Id, roleId: Id, now: Date): Promise<Agent> {
  const workspaceId = member.workspace.id;
  const teammate = await findTeammate(db, workspaceId, agentId);
  checkRoleCanChange(member, teammate, roleId);
  const role = await findActiveRole(db, workspaceId, roleId);
  checkCanGiveRole(member, role);
  await db.update(agents).set({ roleId: role.id }).where(eq(agents.id, agentId));
  return getAgent(db, workspaceId, agentId, now);
}
