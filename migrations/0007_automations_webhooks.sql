-- Webhooks: how many events in a row an endpoint has failed to take after every retry.
-- At 5 it is turned off (domain/webhook-delivery.ts); a success or turning it back on resets it.

ALTER TABLE webhook_endpoints ADD COLUMN failed_events_in_row INTEGER NOT NULL DEFAULT 0;
