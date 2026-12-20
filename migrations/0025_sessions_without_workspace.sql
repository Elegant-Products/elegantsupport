-- A session can be signed in with no workspace: a cloud account whose workspaces were all
-- deleted (or that was removed from them) signs in and creates a new one. Deleting a
-- workspace now empties the workspace of its sessions instead of deleting them, so its
-- members stay signed in. SQLite can't change a column's NOT NULL or its foreign key in
-- place, so the table is rebuilt.

CREATE TABLE sessions_new (
  id TEXT PRIMARY KEY,
  token_hash TEXT NOT NULL UNIQUE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  workspace_id TEXT REFERENCES workspaces(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
INSERT INTO sessions_new (id, token_hash, user_id, workspace_id, created_at, expires_at)
  SELECT id, token_hash, user_id, workspace_id, created_at, expires_at FROM sessions;
DROP TABLE sessions;
ALTER TABLE sessions_new RENAME TO sessions;
CREATE INDEX sessions_user ON sessions (user_id);
