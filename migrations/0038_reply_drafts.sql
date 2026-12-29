-- The reply or note a teammate is still writing on a ticket: one each, seen only by them.
-- Until now it lived in the open dashboard and was lost on reload.
CREATE TABLE reply_drafts (
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  ticket_id TEXT NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
  agent_id TEXT NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  body TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (ticket_id, agent_id)
);
CREATE INDEX reply_drafts_agent ON reply_drafts (agent_id);
CREATE INDEX reply_drafts_workspace ON reply_drafts (workspace_id);
