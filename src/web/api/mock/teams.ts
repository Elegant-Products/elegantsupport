import type { Id, Team } from "../../../shared/types";
import { ApiError, type TeamInput } from "../client";
import { newId, notFound, store } from "./store";

/**
 * Teams in the mock. A team's memberIds and each agent's teamIds describe the
 * same thing from two sides, so every change here updates both.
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

/** Gives every agent the teamIds that match the teams' member lists. */
function syncAgentTeams(): void {
  for (const agent of store.agents) {
    const teamIds: Id[] = [];
    for (const team of store.teams) {
      if (team.memberIds.includes(agent.id)) {
        teamIds.push(team.id);
      }
    }
    agent.teamIds = teamIds;
  }
}

export function saveTeam(input: TeamInput): Team {
  const name = input.name.trim();
  checkNameIsFree(name, input.id);

  let team: Team;
  if (input.id) {
    team = findTeam(input.id);
    team.name = name;
    team.description = input.description.trim();
    team.memberIds = [...input.memberIds];
  } else {
    team = { id: newId("tm"), name, description: input.description.trim(), memberIds: [...input.memberIds] };
    store.teams = [...store.teams, team];
  }
  syncAgentTeams();
  return team;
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
