-- The chat and the contact form are one form now, so the chat's own "Ask for email" setting goes.
UPDATE workspace_settings
SET value = json_remove(value, '$.chatEmail')
WHERE kind = 'widget';
