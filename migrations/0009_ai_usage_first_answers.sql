-- The AI teammate (src/worker/ai/).
--
-- ai_usage: one row per call to the model, for every feature, with the tokens it used.
-- The cloud edition meters AI use from it later; the open app only records it.
--
-- ai_first_answers: what the AI teammate did with a new conversation while it may reply
-- on its own ("resolve_simple"): answered it, or handed it to the team. The ticket is the
-- key, and the row lands in the same batch as the reply, so a conversation is never
-- answered twice, even by a job that runs twice.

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

CREATE TABLE ai_first_answers (
  ticket_id TEXT PRIMARY KEY REFERENCES tickets(id) ON DELETE CASCADE,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  outcome TEXT NOT NULL,
  reason TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX ai_first_answers_workspace_created ON ai_first_answers (workspace_id, created_at);
