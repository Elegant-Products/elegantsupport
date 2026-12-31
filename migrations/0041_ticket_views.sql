-- When each teammate last had a ticket on screen. An alert's email waits a few minutes and
-- is dropped when its reader has seen the ticket since.
CREATE TABLE ticket_views (
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  ticket_id TEXT NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
  agent_id TEXT NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
  viewed_at TEXT NOT NULL,
  PRIMARY KEY (ticket_id, agent_id)
);
CREATE INDEX ticket_views_agent ON ticket_views (agent_id);
CREATE INDEX ticket_views_workspace ON ticket_views (workspace_id);
