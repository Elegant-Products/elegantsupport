-- A mailbox's support address must be confirmed before replies go out from it: a
-- link is emailed to the address (domain/mailboxes.ts), and opening it sets
-- support_address_confirmed. Until then replies go out from the install's own address.
-- A confirmed address belongs to one workspace at most, across the whole install,
-- since every workspace sends through the same email provider.
--
-- Mailboxes made before this have never been confirmed, so they start unconfirmed;
-- Settings → Mailboxes sends their link.

ALTER TABLE mailboxes ADD COLUMN support_address_confirmed INTEGER NOT NULL DEFAULT 0;
CREATE UNIQUE INDEX mailboxes_confirmed_support_address ON mailboxes (lower(support_address)) WHERE support_address_confirmed = 1;

CREATE TABLE mailbox_confirmations (
  id TEXT PRIMARY KEY,
  token_hash TEXT UNIQUE,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  mailbox_id TEXT NOT NULL REFERENCES mailboxes(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
