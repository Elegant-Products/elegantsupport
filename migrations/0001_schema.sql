-- ElegantSupport's first schema. Written by hand; src/worker/db/schema.ts describes the
-- same tables for Drizzle, so a change here goes there too. New changes are new files
-- (0002_…), never edits to this one once it has run anywhere.

-- ---------- Workspaces, people and access ----------

CREATE TABLE workspaces (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  default_language TEXT NOT NULL,
  timezone TEXT NOT NULL,
  brand_color TEXT NOT NULL,
  logo_url TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  job_title TEXT NOT NULL,
  avatar_url TEXT,
  pending_email TEXT,
  password_hash TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE roles (
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT NOT NULL,
  permissions TEXT NOT NULL,
  built_in INTEGER NOT NULL,
  trashed_at TEXT,
  PRIMARY KEY (workspace_id, id)
);

CREATE TABLE agents (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role_id TEXT NOT NULL,
  status TEXT NOT NULL,
  availability TEXT NOT NULL,
  signature TEXT NOT NULL,
  preferences TEXT NOT NULL,
  setup_checklist_dismissed INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  trashed_at TEXT,
  FOREIGN KEY (workspace_id, role_id) REFERENCES roles(workspace_id, id)
);
CREATE UNIQUE INDEX agents_workspace_user ON agents (workspace_id, user_id);

CREATE TABLE teams (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT NOT NULL,
  created_at TEXT NOT NULL,
  trashed_at TEXT
);
CREATE INDEX teams_workspace ON teams (workspace_id);

CREATE TABLE team_members (
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  team_id TEXT NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
  agent_id TEXT NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
  PRIMARY KEY (team_id, agent_id)
);
CREATE INDEX team_members_agent ON team_members (agent_id);

CREATE TABLE sessions (
  id TEXT PRIMARY KEY,
  token_hash TEXT NOT NULL UNIQUE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
CREATE INDEX sessions_user ON sessions (user_id);

CREATE TABLE sign_in_failures (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  ip_address TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX sign_in_failures_email ON sign_in_failures (email, created_at);
CREATE INDEX sign_in_failures_ip ON sign_in_failures (ip_address, created_at);

CREATE TABLE password_resets (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  used_at TEXT
);

CREATE TABLE invites (
  token_hash TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  agent_id TEXT NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
  inviter_agent_id TEXT REFERENCES agents(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  accepted_at TEXT
);

CREATE TABLE email_changes (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  new_email TEXT NOT NULL,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);

-- ---------- Mailboxes, tags and customers ----------

CREATE TABLE mailboxes (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  support_address TEXT NOT NULL,
  forwarding_address TEXT NOT NULL UNIQUE,
  forwarding_verified INTEGER NOT NULL,
  outbound_status TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX mailboxes_workspace ON mailboxes (workspace_id);

CREATE TABLE tags (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  color TEXT NOT NULL,
  trashed_at TEXT
);
CREATE INDEX tags_workspace ON tags (workspace_id);

CREATE TABLE customers (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  company TEXT,
  licence TEXT,
  created_at TEXT NOT NULL,
  last_seen_at TEXT,
  trashed_at TEXT
);
CREATE UNIQUE INDEX customers_workspace_email ON customers (workspace_id, email);

-- ---------- Tickets and messages ----------

CREATE TABLE tickets (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  number INTEGER NOT NULL,
  subject TEXT NOT NULL,
  status TEXT NOT NULL,
  priority TEXT NOT NULL,
  assignee_kind TEXT NOT NULL,
  assignee_agent_id TEXT REFERENCES agents(id),
  mailbox_id TEXT NOT NULL REFERENCES mailboxes(id),
  channel TEXT NOT NULL,
  customer_id TEXT NOT NULL REFERENCES customers(id),
  preview TEXT NOT NULL,
  last_message_at TEXT NOT NULL,
  message_count INTEGER NOT NULL,
  unread INTEGER NOT NULL,
  chat_status TEXT,
  chat_customer_online INTEGER NOT NULL,
  chat_waiting_since TEXT,
  chat_customer_typing INTEGER NOT NULL,
  snoozed_until TEXT,
  merged_into_ticket_id TEXT REFERENCES tickets(id),
  created_at TEXT NOT NULL,
  trashed_at TEXT
);
CREATE UNIQUE INDEX tickets_workspace_number ON tickets (workspace_id, number);
CREATE INDEX tickets_workspace_status ON tickets (workspace_id, status);
CREATE INDEX tickets_customer ON tickets (customer_id);

CREATE TABLE ticket_tags (
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  ticket_id TEXT NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
  tag_id TEXT NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
  PRIMARY KEY (ticket_id, tag_id)
);
CREATE INDEX ticket_tags_tag ON ticket_tags (tag_id);

CREATE TABLE messages (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  ticket_id TEXT NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  author_id TEXT NOT NULL,
  author_name TEXT NOT NULL,
  body TEXT NOT NULL,
  event TEXT,
  event_ticket_id TEXT REFERENCES tickets(id) ON DELETE SET NULL,
  event_detail TEXT,
  rating_score TEXT,
  rating_comment TEXT,
  signature TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX messages_ticket ON messages (ticket_id, created_at);
CREATE INDEX messages_workspace_author ON messages (workspace_id, author_id);

CREATE TABLE attachments (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  message_id TEXT REFERENCES messages(id) ON DELETE CASCADE,
  file_name TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  content_type TEXT NOT NULL,
  width INTEGER,
  height INTEGER,
  storage_key TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX attachments_message ON attachments (message_id);

CREATE TABLE notifications (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  agent_id TEXT NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  ticket_id TEXT NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  read INTEGER NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX notifications_agent ON notifications (agent_id, created_at);

CREATE TABLE saved_replies (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  body TEXT NOT NULL,
  usage_count INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  trashed_at TEXT
);
CREATE INDEX saved_replies_workspace ON saved_replies (workspace_id);

-- ---------- Knowledge base ----------

CREATE TABLE kb_categories (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  slug TEXT NOT NULL,
  description TEXT NOT NULL,
  icon TEXT NOT NULL,
  position INTEGER NOT NULL
);
CREATE UNIQUE INDEX kb_categories_workspace_slug ON kb_categories (workspace_id, slug);

CREATE TABLE kb_articles (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  category_id TEXT NOT NULL REFERENCES kb_categories(id),
  title TEXT NOT NULL,
  slug TEXT NOT NULL,
  body TEXT NOT NULL,
  status TEXT NOT NULL,
  author_agent_id TEXT REFERENCES agents(id) ON DELETE SET NULL,
  views INTEGER NOT NULL,
  helpful_count INTEGER NOT NULL,
  not_helpful_count INTEGER NOT NULL,
  updated_at TEXT NOT NULL,
  trashed_at TEXT
);
CREATE UNIQUE INDEX kb_articles_workspace_slug ON kb_articles (workspace_id, slug);
CREATE INDEX kb_articles_category ON kb_articles (category_id);

-- ---------- Settings ----------

CREATE TABLE workspace_settings (
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (workspace_id, kind)
);

-- ---------- Automations ----------

CREATE TABLE automation_rules (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  enabled INTEGER NOT NULL,
  "trigger" TEXT NOT NULL,
  conditions TEXT NOT NULL,
  actions TEXT NOT NULL,
  position INTEGER NOT NULL,
  last_run_at TEXT,
  run_count INTEGER NOT NULL,
  trashed_at TEXT
);
CREATE INDEX automation_rules_workspace ON automation_rules (workspace_id, position);

-- ---------- API keys, MCP and webhooks ----------

CREATE TABLE api_keys (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  agent_id TEXT NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  prefix TEXT NOT NULL,
  secret_hash TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL,
  last_used_at TEXT
);
CREATE INDEX api_keys_workspace ON api_keys (workspace_id);

CREATE TABLE mcp_connections (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  agent_id TEXT NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
  client_name TEXT NOT NULL,
  connected_at TEXT NOT NULL,
  last_used_at TEXT
);
CREATE INDEX mcp_connections_workspace ON mcp_connections (workspace_id);

CREATE TABLE webhook_endpoints (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  url TEXT NOT NULL,
  events TEXT NOT NULL,
  enabled INTEGER NOT NULL,
  secret TEXT NOT NULL,
  created_at TEXT NOT NULL,
  trashed_at TEXT
);
CREATE INDEX webhook_endpoints_workspace ON webhook_endpoints (workspace_id);

CREATE TABLE webhook_deliveries (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  endpoint_id TEXT NOT NULL REFERENCES webhook_endpoints(id) ON DELETE CASCADE,
  event TEXT NOT NULL,
  "trigger" TEXT NOT NULL,
  succeeded INTEGER NOT NULL,
  response_code INTEGER,
  duration_ms INTEGER NOT NULL,
  request_body TEXT NOT NULL,
  response_body TEXT NOT NULL,
  at TEXT NOT NULL
);
CREATE INDEX webhook_deliveries_endpoint ON webhook_deliveries (endpoint_id, at);

-- ---------- Background jobs ----------

CREATE TABLE jobs (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  payload TEXT NOT NULL,
  run_at TEXT NOT NULL,
  status TEXT NOT NULL,
  attempts INTEGER NOT NULL,
  last_error TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX jobs_due ON jobs (status, run_at);
