-- One connected app can now reach several of a person's workspaces. mcp_connections is the
-- app a person allowed (one OAuth grant); mcp_connection_workspaces is where it may work,
-- as which of the person's agents. Every connection made before this reaches one workspace.
-- grant_owner_id is the id the OAuth grant is stored under: the agent's for those earlier
-- connections, the person's for new ones.

CREATE TABLE mcp_connections_new (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  grant_owner_id TEXT NOT NULL,
  client_id TEXT NOT NULL,
  client_name TEXT NOT NULL,
  connected_at TEXT NOT NULL
);
INSERT INTO mcp_connections_new (id, user_id, grant_owner_id, client_id, client_name, connected_at)
  SELECT mcp_connections.id, agents.user_id, mcp_connections.agent_id, mcp_connections.client_id, mcp_connections.client_name, mcp_connections.connected_at
  FROM mcp_connections INNER JOIN agents ON agents.id = mcp_connections.agent_id;

-- A plain copy first: with its foreign key already in place, dropping the old table would
-- cascade and delete these rows too.
CREATE TABLE mcp_connection_workspaces_copy (
  connection_id TEXT NOT NULL,
  workspace_id TEXT NOT NULL,
  agent_id TEXT NOT NULL,
  last_used_at TEXT
);
INSERT INTO mcp_connection_workspaces_copy (connection_id, workspace_id, agent_id, last_used_at)
  SELECT id, workspace_id, agent_id, last_used_at FROM mcp_connections;

DROP TABLE mcp_connections;
ALTER TABLE mcp_connections_new RENAME TO mcp_connections;
CREATE INDEX mcp_connections_user ON mcp_connections (user_id);

CREATE TABLE mcp_connection_workspaces (
  connection_id TEXT NOT NULL REFERENCES mcp_connections(id) ON DELETE CASCADE,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  agent_id TEXT NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
  last_used_at TEXT,
  PRIMARY KEY (connection_id, workspace_id)
);
INSERT INTO mcp_connection_workspaces (connection_id, workspace_id, agent_id, last_used_at)
  SELECT connection_id, workspace_id, agent_id, last_used_at FROM mcp_connection_workspaces_copy;
DROP TABLE mcp_connection_workspaces_copy;
CREATE INDEX mcp_connection_workspaces_workspace ON mcp_connection_workspaces (workspace_id);
CREATE INDEX mcp_connection_workspaces_agent ON mcp_connection_workspaces (agent_id);
