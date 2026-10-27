-- Each workspace counts its ticket numbers (domain/conversations.ts → takeTicketNumber).
-- The next number used to be the highest one in tickets plus one, so after the newest
-- ticket was deleted for good its number was given again, and links, emails and notes
-- that named "#1044" then pointed at another conversation.

ALTER TABLE workspaces ADD COLUMN last_ticket_number INTEGER NOT NULL DEFAULT 0;
UPDATE workspaces SET last_ticket_number = COALESCE((SELECT MAX(number) FROM tickets WHERE tickets.workspace_id = workspaces.id), 0);
