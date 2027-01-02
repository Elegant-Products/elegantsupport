-- The websites the chat widget has loaded on, whether or not they are allowed to show it
-- (src/worker/domain/widget-sites.ts). Setup reads it to know the widget is really live, and
-- to offer Allow for a website that isn't on the allowed list. Written at most once a day per website.
CREATE TABLE widget_sites (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  hostname TEXT NOT NULL,
  first_seen_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL
);
CREATE UNIQUE INDEX widget_sites_workspace_hostname ON widget_sites (workspace_id, hostname);
CREATE INDEX widget_sites_last_seen ON widget_sites (last_seen_at);
