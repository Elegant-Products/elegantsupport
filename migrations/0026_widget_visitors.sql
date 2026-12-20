-- A website widget's returning visitor (domain/widget-visitors.ts). The widget keeps the
-- token in the visitor's browser and shows the conversations they started from it; once
-- they type the code emailed to an address, every conversation of that address too.
CREATE TABLE widget_visitors (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  verified_email TEXT,
  pending_email TEXT,
  code_hash TEXT,
  code_expires_at TEXT,
  code_attempts INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
CREATE INDEX widget_visitors_expires ON widget_visitors (expires_at);

-- The visitor whose widget started the ticket; null for email and the help centre's form.
ALTER TABLE tickets ADD COLUMN widget_visitor_id TEXT REFERENCES widget_visitors(id) ON DELETE SET NULL;
CREATE INDEX tickets_widget_visitor ON tickets (widget_visitor_id) WHERE widget_visitor_id IS NOT NULL;
