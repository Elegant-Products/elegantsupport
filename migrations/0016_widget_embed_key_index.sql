-- The widget's public endpoints find their workspace by its embed key on every call
-- (domain/widget-access.ts). The key lives in the widget settings' JSON, so this
-- indexes that expression; without it each call read every workspace_settings row.

CREATE INDEX workspace_settings_embed_key ON workspace_settings (json_extract(value, '$.embedKey'));
