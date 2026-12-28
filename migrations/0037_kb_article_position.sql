-- Each article's place in its category, which the help centre and the widget follow
-- (shared/knowledge-base.ts → inCategoryOrder). Until now they showed the most read first,
-- so every category starts in that order and no help centre changes until someone moves an article.
ALTER TABLE kb_articles ADD COLUMN position INTEGER NOT NULL DEFAULT 0;

UPDATE kb_articles
SET position = ranked.position
FROM (
  SELECT id, ROW_NUMBER() OVER (PARTITION BY category_id ORDER BY views DESC, slug) - 1 AS position
  FROM kb_articles
) AS ranked
WHERE kb_articles.id = ranked.id;
