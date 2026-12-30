-- The number on the desktop and mobile apps' icon counts unread tickets in every workspace
-- the person belongs to, once a minute, so it finds them without reading the whole inbox.
CREATE INDEX tickets_workspace_unread ON tickets (workspace_id, unread);
