-- Account links (invites, password resets, email-change confirmations) get an id of
-- their own, and their token is made when the email is sent, not when the link is
-- asked for (domain/account-emails.ts). The queued job names the link's row, so no
-- usable token waits in the jobs table; the row keeps only the token's SHA-256, which
-- stays null until the email goes.
--
-- SQLite can't change a primary key, so each table is made again. Links already in
-- them keep working: their hash becomes their id as well.

CREATE TABLE password_resets_new (
  id TEXT PRIMARY KEY,
  token_hash TEXT UNIQUE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  used_at TEXT
);
INSERT INTO password_resets_new (id, token_hash, user_id, created_at, expires_at, used_at)
  SELECT token_hash, token_hash, user_id, created_at, expires_at, used_at FROM password_resets;
DROP TABLE password_resets;
ALTER TABLE password_resets_new RENAME TO password_resets;

CREATE TABLE invites_new (
  id TEXT PRIMARY KEY,
  token_hash TEXT UNIQUE,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  agent_id TEXT NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
  inviter_agent_id TEXT REFERENCES agents(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  accepted_at TEXT
);
INSERT INTO invites_new (id, token_hash, workspace_id, agent_id, inviter_agent_id, created_at, expires_at, accepted_at)
  SELECT token_hash, token_hash, workspace_id, agent_id, inviter_agent_id, created_at, expires_at, accepted_at FROM invites;
DROP TABLE invites;
ALTER TABLE invites_new RENAME TO invites;

CREATE TABLE email_changes_new (
  id TEXT PRIMARY KEY,
  token_hash TEXT UNIQUE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  new_email TEXT NOT NULL,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
INSERT INTO email_changes_new (id, token_hash, user_id, new_email, created_at, expires_at)
  SELECT token_hash, token_hash, user_id, new_email, created_at, expires_at FROM email_changes;
DROP TABLE email_changes;
ALTER TABLE email_changes_new RENAME TO email_changes;
