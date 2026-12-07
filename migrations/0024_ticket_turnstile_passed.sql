-- Whether the contact form or chat that started the ticket passed Turnstile
-- (domain/automatic-replies.ts). Automatic replies only email a widget ticket's address
-- when it did, or when the address has written in by email before. Older tickets read
-- as not passed.
ALTER TABLE tickets ADD COLUMN turnstile_passed INTEGER NOT NULL DEFAULT 0;
