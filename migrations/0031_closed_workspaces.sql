-- A workspace a host has closed but not erased, like one its Owner deleted in the cloud, which
-- can be restored for a while. Nothing reaches it while closed_at is set (src/worker/db/open-workspaces.ts).
ALTER TABLE workspaces ADD COLUMN closed_at TEXT;
