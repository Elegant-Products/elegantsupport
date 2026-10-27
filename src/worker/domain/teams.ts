import { and, asc, eq, inArray, isNotNull, isNull } from "drizzle-orm";
import type { Id, Team, TeamInput } from "../../shared/types";
import { runTogether, selectByIds, type Db, type Statement } from "../db/client";
import { agents, teamMembers, teams } from "../db/schema";
import type { SignedInMember } from "../env";
import { newId } from "../lib/ids";
import { notFound, RequestError } from "../lib/errors";
import { isoTime } from "../lib/time";
import { checkNameIsFree } from "./names";

/**
 * Teams and who is on them (team_members). An agent's teamIds come from the same
 * rows (domain/agents.ts). A team in Trash keeps its members, and an agent in Trash
 * keeps their teams; neither shows until it is restored.
 */

type TeamRow = typeof teams.$inferSelect;

interface Membership {
  teamId: Id;
  agentId: Id;
  agentTrashed: boolean;
}

async function membershipsOf(db: Db, workspaceId: Id, teamIds: Id[]): Promise<Membership[]> {
  if (teamIds.length === 0) {
    return [];
  }
  const rows = await selectByIds(teamIds, (chunk) =>
    db
      .select({ teamId: teamMembers.teamId, agentId: teamMembers.agentId, agentTrashedAt: agents.trashedAt })
      .from(teamMembers)
      .innerJoin(agents, eq(agents.id, teamMembers.agentId))
      .where(and(eq(teamMembers.workspaceId, workspaceId), inArray(teamMembers.teamId, chunk))),
  );
  const memberships: Membership[] = [];
  for (const row of rows) {
    memberships.push({ teamId: row.teamId, agentId: row.agentId, agentTrashed: row.agentTrashedAt !== null });
  }
  return memberships;
}

/** The team as the API returns it: members in Trash are left out. */
function toTeam(row: TeamRow, memberships: Membership[]): Team {
  const memberIds: Id[] = [];
  for (const membership of memberships) {
    if (membership.teamId === row.id && !membership.agentTrashed) {
      memberIds.push(membership.agentId);
    }
  }
  return { id: row.id, name: row.name, description: row.description, memberIds, trashedAt: row.trashedAt };
}

async function presentTeams(db: Db, workspaceId: Id, rows: TeamRow[]): Promise<Team[]> {
  const memberships = await membershipsOf(
    db,
    workspaceId,
    rows.map((row) => row.id),
  );
  return rows.map((row) => toTeam(row, memberships));
}

/** Every team not in Trash, oldest first. */
export async function listTeams(db: Db, member: SignedInMember): Promise<Team[]> {
  const workspaceId = member.workspace.id;
  const rows = await db
    .select()
    .from(teams)
    .where(and(eq(teams.workspaceId, workspaceId), isNull(teams.trashedAt)))
    .orderBy(asc(teams.createdAt));
  return presentTeams(db, workspaceId, rows);
}

/** Teams in Trash, for the Trash page. Their members show as they will once the team is restored. */
export async function trashedTeams(db: Db, workspaceId: Id): Promise<Team[]> {
  const rows = await db
    .select()
    .from(teams)
    .where(and(eq(teams.workspaceId, workspaceId), isNotNull(teams.trashedAt)))
    .orderBy(asc(teams.createdAt));
  return presentTeams(db, workspaceId, rows);
}

/** Every member must be a teammate in this workspace who isn't in Trash. Repeats count once. */
async function checkMembers(db: Db, workspaceId: Id, memberIds: Id[]): Promise<Id[]> {
  const unique = [...new Set(memberIds)];
  if (unique.length === 0) {
    return unique;
  }
  const found = await selectByIds(unique, (chunk) =>
    db
      .select({ id: agents.id })
      .from(agents)
      .where(and(eq(agents.workspaceId, workspaceId), inArray(agents.id, chunk), isNull(agents.trashedAt))),
  );
  if (found.length !== unique.length) {
    throw notFound("teammate");
  }
  return unique;
}

async function findTeam(db: Db, workspaceId: Id, teamId: Id): Promise<TeamRow> {
  const row = await db.query.teams.findFirst({ where: and(eq(teams.workspaceId, workspaceId), eq(teams.id, teamId), isNull(teams.trashedAt)) });
  if (!row) {
    throw notFound("team");
  }
  return row;
}

/**
 * Creates a team, or updates it when `id` is given. Members in Trash stay on the team:
 * the form never shows them, so leaving them out of `memberIds` doesn't remove them.
 */
export async function saveTeam(db: Db, member: SignedInMember, input: TeamInput, now: Date): Promise<Team> {
  const workspaceId = member.workspace.id;
  const name = input.name.trim();
  if (name === "") {
    throw new RequestError(400, "Enter a name for the team.");
  }
  const allTeams = await db.select().from(teams).where(eq(teams.workspaceId, workspaceId));
  checkNameIsFree(allTeams, name, input.id, "team");
  const memberIds = await checkMembers(db, workspaceId, input.memberIds);

  const statements: Statement[] = [];
  let teamId: Id;
  if (input.id) {
    const team = await findTeam(db, workspaceId, input.id);
    teamId = team.id;
    const trashedMembers = (await membershipsOf(db, workspaceId, [teamId])).filter((membership) => membership.agentTrashed);
    for (const membership of trashedMembers) {
      memberIds.push(membership.agentId);
    }
    statements.push(db.update(teams).set({ name, description: input.description.trim() }).where(eq(teams.id, teamId)));
    statements.push(db.delete(teamMembers).where(eq(teamMembers.teamId, teamId)));
  } else {
    teamId = newId("tm");
    statements.push(
      db.insert(teams).values({ id: teamId, workspaceId, name, description: input.description.trim(), createdAt: isoTime(now), trashedAt: null }),
    );
  }
  for (const agentId of memberIds) {
    statements.push(db.insert(teamMembers).values({ workspaceId, teamId, agentId }));
  }
  await runTogether(db, statements);

  const [row] = await db.select().from(teams).where(eq(teams.id, teamId));
  const [team] = await presentTeams(db, workspaceId, [row]);
  return team;
}
