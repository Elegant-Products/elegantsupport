import { and, asc, count, desc, eq, gt, isNotNull, isNull, ne, type SQL, sql } from "drizzle-orm";
import type { Id, KbArticle, KbArticleInput, KbCategory } from "../../shared/types";
import type { Db } from "../db/client";
import { agents, kbArticles, kbCategories, users } from "../db/schema";
import type { SignedInMember } from "../env";
import { notFound } from "../lib/errors";
import { newId } from "../lib/ids";
import { isoTime } from "../lib/time";

/**
 * The knowledge base as agents see it: categories with their article counts,
 * articles of every status, and saving one. The public help centre reads the
 * same tables through domain/help-centre-site.ts, which only ever shows
 * published articles in public collections.
 */

type ArticleRow = typeof kbArticles.$inferSelect;

// ---------- Categories ----------

/** In the knowledge base's order. Each counts its articles that aren't in Trash, drafts included. */
export async function listKbCategories(db: Db, workspaceId: Id): Promise<KbCategory[]> {
  const categories = await db.select().from(kbCategories).where(eq(kbCategories.workspaceId, workspaceId)).orderBy(kbCategories.position);
  const counts = await db
    .select({ categoryId: kbArticles.categoryId, articles: count() })
    .from(kbArticles)
    .where(and(eq(kbArticles.workspaceId, workspaceId), isNull(kbArticles.trashedAt)))
    .groupBy(kbArticles.categoryId);
  const countByCategory = new Map<Id, number>();
  for (const row of counts) {
    countByCategory.set(row.categoryId, row.articles);
  }
  const listed: KbCategory[] = [];
  for (const category of categories) {
    listed.push({
      id: category.id,
      name: category.name,
      slug: category.slug,
      description: category.description,
      icon: category.icon,
      articleCount: countByCategory.get(category.id) ?? 0,
    });
  }
  return listed;
}

/** A category of this workspace, or a 404. */
async function checkCategory(db: Db, workspaceId: Id, categoryId: Id): Promise<void> {
  const category = await db.query.kbCategories.findFirst({ where: and(eq(kbCategories.workspaceId, workspaceId), eq(kbCategories.id, categoryId)) });
  if (!category) {
    throw notFound("category");
  }
}

// ---------- Articles ----------

/** The one place an article row becomes a KbArticle. The author is whoever wrote it first; a removed author leaves no name. */
function toKbArticle(row: ArticleRow, authorName: string | null): KbArticle {
  return {
    id: row.id,
    categoryId: row.categoryId,
    title: row.title,
    slug: row.slug,
    body: row.body,
    status: row.status,
    updatedAt: row.updatedAt,
    views: row.views,
    helpfulVotes: { helpful: row.helpfulCount, notHelpful: row.notHelpfulCount },
    authorName: authorName ?? "",
    trashedAt: row.trashedAt,
  };
}

async function selectArticles(db: Db, workspaceId: Id, condition: SQL | undefined): Promise<KbArticle[]> {
  const rows = await db
    .select({ article: kbArticles, authorName: users.name })
    .from(kbArticles)
    .leftJoin(agents, eq(agents.id, kbArticles.authorAgentId))
    .leftJoin(users, eq(users.id, agents.userId))
    .where(and(eq(kbArticles.workspaceId, workspaceId), condition))
    .orderBy(desc(kbArticles.updatedAt));
  const articles: KbArticle[] = [];
  for (const row of rows) {
    articles.push(toKbArticle(row.article, row.authorName));
  }
  return articles;
}

/**
 * Up to `limit` articles not in Trash, drafts included, in the order they were written,
 * after the one at `afterPosition`. An article's position is its rowid. For the data export.
 */
export async function kbArticlePage(db: Db, workspaceId: Id, afterPosition: number, limit: number): Promise<Array<{ position: number; article: KbArticle }>> {
  const position = sql<number>`${kbArticles}.rowid`;
  const rows = await db
    .select({ article: kbArticles, authorName: users.name, position })
    .from(kbArticles)
    .leftJoin(agents, eq(agents.id, kbArticles.authorAgentId))
    .leftJoin(users, eq(users.id, agents.userId))
    .where(and(eq(kbArticles.workspaceId, workspaceId), isNull(kbArticles.trashedAt), gt(position, afterPosition)))
    .orderBy(asc(position))
    .limit(limit);
  const page: Array<{ position: number; article: KbArticle }> = [];
  for (const row of rows) {
    page.push({ position: row.position, article: toKbArticle(row.article, row.authorName) });
  }
  return page;
}

/** Every article not in Trash, or one category's, most recently updated first. */
export async function listKbArticles(db: Db, workspaceId: Id, categoryId: Id | null): Promise<KbArticle[]> {
  let inCategory: SQL | undefined;
  if (categoryId) {
    inCategory = eq(kbArticles.categoryId, categoryId);
  }
  return selectArticles(db, workspaceId, and(isNull(kbArticles.trashedAt), inCategory));
}

/** The articles in Trash, for the Trash page. */
export async function listTrashedKbArticles(db: Db, workspaceId: Id): Promise<KbArticle[]> {
  return selectArticles(db, workspaceId, isNotNull(kbArticles.trashedAt));
}

/** One article. An article in Trash still opens, so the editor can say so and offer to restore it. */
export async function getKbArticle(db: Db, workspaceId: Id, articleId: Id): Promise<KbArticle> {
  const [article] = await selectArticles(db, workspaceId, eq(kbArticles.id, articleId));
  if (!article) {
    throw notFound("article");
  }
  return article;
}

/** "Send through SMTP!" → "send-through-smtp". A title with no letters or digits becomes "article". */
function slugFrom(title: string): string {
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  if (slug === "") {
    return "article";
  }
  return slug;
}

/**
 * The article's address on the help centre: its title as a slug. A second
 * article with the same title gets -2, then -3, so every address stays unique.
 */
async function uniqueSlug(db: Db, workspaceId: Id, title: string, articleId: Id): Promise<string> {
  const base = slugFrom(title);
  const taken = await db
    .select({ slug: kbArticles.slug })
    .from(kbArticles)
    .where(and(eq(kbArticles.workspaceId, workspaceId), ne(kbArticles.id, articleId)));
  const takenSlugs = new Set<string>();
  for (const row of taken) {
    takenSlugs.add(row.slug);
  }
  let slug = base;
  let number = 2;
  while (takenSlugs.has(slug)) {
    slug = `${base}-${number}`;
    number += 1;
  }
  return slug;
}

/** An article of this workspace, in Trash or not, or a 404. */
async function findArticleRow(db: Db, workspaceId: Id, articleId: Id): Promise<ArticleRow> {
  const row = await db.query.kbArticles.findFirst({ where: and(eq(kbArticles.workspaceId, workspaceId), eq(kbArticles.id, articleId)) });
  if (!row) {
    throw notFound("article");
  }
  return row;
}

/**
 * Creates an article, or updates it when `input.id` is given. The slug
 * follows the title, as the mock's does. A new article's author is the
 * agent saving it; an update keeps the author, the views and the votes.
 */
export async function saveKbArticle(db: Db, member: SignedInMember, input: KbArticleInput, now: Date): Promise<KbArticle> {
  const workspaceId = member.workspace.id;
  await checkCategory(db, workspaceId, input.categoryId);
  const updatedAt = isoTime(now);

  if (input.id) {
    await findArticleRow(db, workspaceId, input.id);
    const slug = await uniqueSlug(db, workspaceId, input.title, input.id);
    await db
      .update(kbArticles)
      .set({ categoryId: input.categoryId, title: input.title, body: input.body, status: input.status, slug, updatedAt })
      .where(and(eq(kbArticles.workspaceId, workspaceId), eq(kbArticles.id, input.id)));
    return getKbArticle(db, workspaceId, input.id);
  }

  const articleId = newId("ka");
  const slug = await uniqueSlug(db, workspaceId, input.title, articleId);
  await db.insert(kbArticles).values({
    id: articleId,
    workspaceId,
    categoryId: input.categoryId,
    title: input.title,
    slug,
    body: input.body,
    status: input.status,
    authorAgentId: member.agent.id,
    views: 0,
    helpfulCount: 0,
    notHelpfulCount: 0,
    updatedAt,
    trashedAt: null,
  });
  return getKbArticle(db, workspaceId, articleId);
}
