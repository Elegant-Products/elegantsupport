-- A category's earlier help centre addresses (domain/knowledge-base.ts → updateKbCategory).
-- Renaming a category changes its slug; /collections/<old slug> then redirects to the new one.
-- A category that later takes one of these slugs wins it, and the old row goes.
CREATE TABLE kb_category_old_slugs (
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  slug TEXT NOT NULL,
  category_id TEXT NOT NULL REFERENCES kb_categories(id) ON DELETE CASCADE,
  PRIMARY KEY (workspace_id, slug)
);
CREATE INDEX kb_category_old_slugs_category ON kb_category_old_slugs (category_id);
