-- An article's earlier help centre addresses (domain/knowledge-base.ts → saveKbArticle).
-- Renaming an article changes its slug; /articles/<old slug> then redirects to the new one.
-- An article that later takes one of these slugs wins it, and the old row goes.
CREATE TABLE kb_article_old_slugs (
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  slug TEXT NOT NULL,
  article_id TEXT NOT NULL REFERENCES kb_articles(id) ON DELETE CASCADE,
  PRIMARY KEY (workspace_id, slug)
);
CREATE INDEX kb_article_old_slugs_article ON kb_article_old_slugs (article_id);
