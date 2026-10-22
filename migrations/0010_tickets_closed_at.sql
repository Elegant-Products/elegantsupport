-- When a ticket was last closed: set when it closes, cleared when it opens again
-- (domain/ticket-status.ts writes it with the status, everywhere a status changes).
-- Reports read it for resolution times and tickets resolved per day.
--
-- Tickets already closed take the time of their last message, the closest record of
-- when they closed.

ALTER TABLE tickets ADD COLUMN closed_at TEXT;
UPDATE tickets SET closed_at = last_message_at WHERE status = 'closed';
CREATE INDEX tickets_workspace_closed ON tickets (workspace_id, closed_at) WHERE closed_at IS NOT NULL;
CREATE INDEX tickets_workspace_created ON tickets (workspace_id, created_at);
