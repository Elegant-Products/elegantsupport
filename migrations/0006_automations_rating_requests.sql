-- Satisfaction ratings: each rating email's link. The link holds a random token; only its
-- SHA-256 is kept, like sessions and password resets. The id is the job that sent the
-- email, so a job that runs twice replaces its own link instead of making a second one.

CREATE TABLE rating_requests (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  ticket_id TEXT NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
CREATE INDEX rating_requests_ticket ON rating_requests (ticket_id);
