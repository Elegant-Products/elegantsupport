-- Whether an email reply reached the customer (domain/email-delivery.ts). Null for every
-- message that doesn't go by email, and for a reply not sent yet. 'sent' once Postmark
-- (or the outbox) took it; 'failed' when Postmark refused it, the sending job ran out of
-- tries, or Postmark's bounce or spam complaint webhook reported it, with the reason in
-- delivery_problem. provider_message_id is Postmark's MessageID, which its webhooks name.

ALTER TABLE messages ADD COLUMN delivery_status TEXT;
ALTER TABLE messages ADD COLUMN delivery_problem TEXT;
ALTER TABLE messages ADD COLUMN provider_message_id TEXT;
CREATE INDEX messages_provider_message ON messages (provider_message_id) WHERE provider_message_id IS NOT NULL;
