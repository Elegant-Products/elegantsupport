-- Preview links for a help centre that's off (domain/help-centre-preview.ts): Settings →
-- Help centre → Preview opens /help?preview=<token>. Only the token's SHA-256 is kept.
-- A link works for ten minutes, on any host that serves its workspace's help centre;
-- the hourly cron deletes the expired ones.

CREATE TABLE help_centre_previews (
  token_hash TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
CREATE INDEX help_centre_previews_expires_at ON help_centre_previews (expires_at);
