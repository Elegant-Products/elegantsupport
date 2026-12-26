-- The out-of-hours reply can now skip email (shared/types.ts → BusinessHours.awayReply).
-- Until now it always answered email, so every saved reply keeps doing that.
UPDATE workspace_settings
SET value = json_set(value, '$.awayReply.answersEmail', json('true'))
WHERE kind = 'businessHours';
