-- Settings → Website widget has a Layout. Every widget saved before it gets the tabs, the default.
UPDATE workspace_settings
SET value = json_set(value, '$.layout', 'tabs')
WHERE kind = 'widget' AND json_extract(value, '$.layout') IS NULL;
