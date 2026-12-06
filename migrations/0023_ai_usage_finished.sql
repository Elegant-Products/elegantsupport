-- Whether the model finished the answer of each logged call (ai/usage.ts): not cut off at
-- its token limit and not refused. A host that bills for AI replies counts only these.
-- Calls logged before this column existed read as not finished.
ALTER TABLE ai_usage ADD COLUMN finished INTEGER NOT NULL DEFAULT 0;
