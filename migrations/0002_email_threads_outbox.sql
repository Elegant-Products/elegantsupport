-- Email in and out (src/worker/email).

-- Every email that belongs to a ticket, by its Message-ID header: the customer's mail
-- that came in, and the replies that went out. A customer's reply names earlier
-- Message-IDs in In-Reply-To and References, which is how it finds its ticket.
CREATE TABLE email_messages (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  ticket_id TEXT NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
  message_id TEXT REFERENCES messages(id) ON DELETE CASCADE,
  direction TEXT NOT NULL,
  header_message_id TEXT NOT NULL,
  original_storage_key TEXT,
  created_at TEXT NOT NULL
);
CREATE UNIQUE INDEX email_messages_header ON email_messages (workspace_id, header_message_id);
CREATE INDEX email_messages_ticket ON email_messages (ticket_id, created_at);
CREATE INDEX email_messages_message ON email_messages (message_id);

-- Mail the Worker would have sent while no Postmark server token is set: local
-- development and tests. Shown on the dashboard's /dev/outbox page in development.
CREATE TABLE outbox (
  id TEXT PRIMARY KEY,
  workspace_id TEXT REFERENCES workspaces(id) ON DELETE CASCADE,
  from_address TEXT NOT NULL,
  to_address TEXT NOT NULL,
  reply_to TEXT,
  subject TEXT NOT NULL,
  text_body TEXT NOT NULL,
  html_body TEXT,
  headers TEXT NOT NULL,
  attachments TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX outbox_created ON outbox (created_at);
