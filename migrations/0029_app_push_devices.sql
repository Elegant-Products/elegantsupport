-- The mobile app's push devices (lib/app-push.ts). Its endpoint is an Expo push token, which
-- comes with no keys to encrypt to, so p256dh and auth can now be null. SQLite can't drop a
-- NOT NULL, so the table is made again with its rows copied. No other table refers to it.
CREATE TABLE push_devices_new (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  agent_id TEXT NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
  endpoint TEXT NOT NULL,
  p256dh TEXT,
  auth TEXT,
  label TEXT NOT NULL,
  created_at TEXT NOT NULL,
  last_used_at TEXT NOT NULL
);
INSERT INTO push_devices_new (id, workspace_id, agent_id, endpoint, p256dh, auth, label, created_at, last_used_at)
  SELECT id, workspace_id, agent_id, endpoint, p256dh, auth, label, created_at, last_used_at FROM push_devices;
DROP TABLE push_devices;
ALTER TABLE push_devices_new RENAME TO push_devices;
CREATE UNIQUE INDEX push_devices_agent_endpoint ON push_devices (agent_id, endpoint);
