-- Push notifications (domain/push.ts). A row per device an agent turned push on for: the
-- browser's push endpoint and the keys its messages are encrypted to. The same browser can
-- be on for agents in several workspaces, so the endpoint is unique per agent.
CREATE TABLE push_devices (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  agent_id TEXT NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
  endpoint TEXT NOT NULL,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  label TEXT NOT NULL,
  created_at TEXT NOT NULL,
  last_used_at TEXT NOT NULL
);
CREATE UNIQUE INDEX push_devices_agent_endpoint ON push_devices (agent_id, endpoint);

-- The install's own key pair for push (VAPID), made the first time it's needed. The private
-- key is encrypted with SETTINGS_ENCRYPTION_KEY. One row at most.
CREATE TABLE push_keys (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  public_key TEXT NOT NULL,
  private_key TEXT NOT NULL,
  created_at TEXT NOT NULL
);

-- The Desktop channel is now Push. Desktop was off unless an agent turned it on, so the two
-- kinds push starts on for (shared/notification-preferences.ts) start on for everyone; push
-- still reaches nobody until they turn it on for a device.
UPDATE agents SET preferences = replace(preferences, '"desktop":', '"push":');
UPDATE agents SET preferences = json_set(preferences, '$.notifications.kinds.chat_started.push', json('true'))
  WHERE json_type(preferences, '$.notifications.kinds.chat_started') IS NOT NULL;
UPDATE agents SET preferences = json_set(preferences, '$.notifications.kinds.customer_message.push', json('true'))
  WHERE json_type(preferences, '$.notifications.kinds.customer_message') IS NOT NULL;
