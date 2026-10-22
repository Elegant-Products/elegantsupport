-- The MCP server's sign-in (src/worker/mcp/).

-- OAuth's own records: registered apps, consent pages in progress, grants and hashed
-- tokens. @cloudflare/workers-oauth-provider writes them through Cloudflare KV's API,
-- which mcp/oauth-store.ts answers from this table, so an install needs no KV namespace.
-- They don't belong to a workspace: an app registers once for the whole install, and
-- each grant names its connection, whose row below carries the workspace.
-- expires_at is in unix seconds; null keeps the record until it is deleted.
CREATE TABLE oauth_records (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  metadata TEXT,
  expires_at INTEGER
);
CREATE INDEX oauth_records_expires_at ON oauth_records (expires_at);

-- A connected app is one OAuth grant: an agent allowed an app (Claude, ChatGPT, Codex…)
-- into their workspace. client_id says which app, so connecting it again replaces the row.
-- The table had no sign-in behind it until now and held only seeded demo rows, so it is
-- made again rather than altered.
DROP TABLE mcp_connections;
CREATE TABLE mcp_connections (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  agent_id TEXT NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
  client_id TEXT NOT NULL,
  client_name TEXT NOT NULL,
  connected_at TEXT NOT NULL,
  last_used_at TEXT
);
CREATE INDEX mcp_connections_workspace ON mcp_connections (workspace_id);
