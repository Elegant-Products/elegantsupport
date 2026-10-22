import type { Id, Team } from "../../../shared/types";
import { ApiError, type TeamInput } from "../client";
import { newId, notFound, store } from "./store";
import { isTrashed } from "./trash";

/**
 * Teams in the mock. A team's memberIds and each agent's teamIds describe the
 * same thing from two sides, so every change here updates both. A team in
 * Trash keeps its members, and an agent in Trash keeps their teams; neither
 * shows until it is restored.
 */

function findTeam(teamId: Id): Team {
  return store.teams.find((team) => team.id === teamId) ?? notFound("team");
}

function checkNameIsFree(name: string, teamId: Id | undefined): void {
  for (const team of store.teams) {
    const sameName = team.name.toLowerCase() === name.toLowerCase();
    if (sameName && team.id !== teamId) {
      throw new ApiError(`You already have a team called ${name}. Choose another name.`, 409);
    }
  }
}

/** Gives every agent the teamIds that match the member lists of the teams that aren't in Trash. */
export function syncAgentTeams(): void {
  for (const agent of store.agents) {
    const teamIds: Id[] = [];
    for (const team of store.teams) {
      if (!isTrashed(team) && team.memberIds.includes(agent.id)) {
        teamIds.push(team.id);
      }
    }
    agent.teamIds = teamIds;
  }
}

function isTrashedAgent(agentId: Id): boolean {
  const agent = store.agents.find((candidate) => candidate.id === agentId);
  return agent !== undefined && isTrashed(agent);
}

/** The team as the API returns it: members in Trash are left out, and come back when they are restored. */
export function presentTeam(team: Team): Team {
  const memberIds: Id[] = [];
  for (const memberId of team.memberIds) {
    if (!isTrashedAgent(memberId)) {
      memberIds.push(memberId);
    }
  }
  return { ...team, memberIds };
}

/** The team's members who are in Trash. Saving the team keeps them, since the form never shows them. */
function trashedMembersOf(team: Team): Id[] {
  return team.memberIds.filter(isTrashedAgent);
}

export function saveTeam(input: TeamInput): Team {
  const name = input.name.trim();
  checkNameIsFree(name, input.id);

  let team: Team;
  if (input.id) {
    team = findTeam(input.id);
    team.name = name;
    team.description = input.description.trim();
    team.memberIds = [...input.memberIds, ...trashedMembersOf(team)];
  } else {
    team = { id: newId("tm"), name, description: input.description.trim(), memberIds: [...input.memberIds], trashedAt: null };
    store.teams = [...store.teams, team];
  }
  syncAgentTeams();
  return presentTeam(team);
}

export function deleteTeam(teamId: Id): void {
  findTeam(teamId);
  store.teams = store.teams.filter((team) => team.id !== teamId);
  syncAgentTeams();
}

/** Takes a removed agent off every team they were on. */
export function removeFromAllTeams(agentId: Id): void {
  for (const team of store.teams) {
    team.memberIds = team.memberIds.filter((memberId) => memberId !== agentId);
  }
}
