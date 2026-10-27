-- Settings → Export data (domain/data-export.ts). Each export is built by background
-- jobs, one file of the archive after another, into R2; this row is its progress, and
-- once it is ready, the download. The row and the archive are deleted 7 days after it
-- finished.
CREATE TABLE data_exports (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  -- "running", "completed" or "failed".
  status TEXT NOT NULL,
  -- Where the next file of the archive starts (JSON: which part, after which record).
  cursor TEXT NOT NULL,
  -- The archive's files written so far, in order, as the ZIP's central directory needs
  -- them (JSON). Emptied once the archive is put together.
  files TEXT NOT NULL,
  conversations_total INTEGER NOT NULL,
  conversations_done INTEGER NOT NULL,
  size_bytes INTEGER,
  error TEXT,
  started_by_name TEXT NOT NULL,
  started_at TEXT NOT NULL,
  finished_at TEXT,
  expires_at TEXT
);
CREATE INDEX data_exports_workspace ON data_exports (workspace_id, started_at);
CREATE INDEX data_exports_expires ON data_exports (expires_at) WHERE expires_at IS NOT NULL;
-- One running export per workspace, so two clicks at once can't start two.
CREATE UNIQUE INDEX data_exports_one_running ON data_exports (workspace_id) WHERE status = 'running';
