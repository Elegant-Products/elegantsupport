-- Round-robin assignment: whose turn it was last in each team, so an automation rule
-- that assigns to a team gives the next conversation to the member after them.

CREATE TABLE automation_round_robin (
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  team_id TEXT PRIMARY KEY REFERENCES teams(id) ON DELETE CASCADE,
  last_agent_id TEXT NOT NULL REFERENCES agents(id) ON DELETE CASCADE
);
