-- The website widget's live chats. The widget runs on the customer's own site, so
-- it can't use the dashboard's cookie: starting a chat hands it a random token,
-- and only the token's SHA-256 is stored. One session per chat ticket.
CREATE TABLE widget_chat_sessions (
  token_hash TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  ticket_id TEXT NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
CREATE INDEX widget_chat_sessions_ticket ON widget_chat_sessions (ticket_id);
