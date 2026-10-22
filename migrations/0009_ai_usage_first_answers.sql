-- The AI teammate (src/worker/ai/).
--
-- ai_usage: one row per call to the model, for every feature, with the tokens it used.
-- The cloud edition meters AI use from it later; the open app only records it.

CREATE TABLE ai_usage (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  feature TEXT NOT NULL,
  provider TEXT NOT NULL,
  model TEXT NOT NULL,
  input_tokens INTEGER NOT NULL,
  output_tokens INTEGER NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX ai_usage_workspace_created ON ai_usage (workspace_id, created_at);
