import { and, asc, count, desc, eq, gt, isNotNull, isNull, ne, type SQL, sql } from "drizzle-orm";
import type { Id, KbArticle, KbArticleInput, KbCategory, KbCategoryInput, Workspace } from "../../shared/types";
import { runTogether, type Db, type Statement } from "../db/client";
import { agents, kbArticleOldSlugs, kbArticles, kbCategories, kbCategoryOldSlugs, users } from "../db/schema";
import type { SignedInMember } from "../env";
import { notFound, RequestError } from "../lib/errors";
import { newId } from "../lib/ids";
import { inCategoryOrder, lastPlace } from "../../shared/knowledge-base";
import { articleSlug, categorySlug } from "../../shared/slugs";
import { isoTime } from "../lib/time";
import { sameIds } from "../lib/order";
import { forgetPublicCategory, keepPublicCategoriesAsTheyAre } from "./help-centre-settings";

/**
 * The knowledge base as agents see it: categories with their article counts,
 * adding, changing, ordering and deleting them, articles of every status, and saving one. The public help centre reads the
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

type CategoryRow = typeof kbCategories.$inferSelect;

function toKbCategory(row: CategoryRow, articleCount: number): KbCategory {
  return { id: row.id, name: row.name, slug: row.slug, description: row.description, icon: row.icon, articleCount };
}

async function categoryRows(db: Db, workspaceId: Id): Promise<CategoryRow[]> {
  return db.select().from(kbCategories).where(eq(kbCategories.workspaceId, workspaceId)).orderBy(kbCategories.position);
}

/**
 * Category names are unique in a workspace, ignoring case. Returns the slug the name gives:
 * its address on the help centre, with -2 and on when another category has it.
 */
function slugForName(categories: CategoryRow[], name: string, ownId: Id | null): string {
  const otherSlugs = new Set<string>();
  for (const category of categories) {
    if (category.id === ownId) {
      continue;
    }
    if (category.name.toLowerCase() === name.toLowerCase()) {
      throw new RequestError(409, `You already have a category called ${category.name}. Choose another name.`);
    }
    otherSlugs.add(category.slug);
  }
  return categorySlug(name, otherSlugs);
}

/** How many articles are in the category, drafts and articles in Trash included. */
async function articlesInCategory(db: Db, workspaceId: Id, categoryId: Id): Promise<number> {
  const [row] = await db
    .select({ articles: count() })
    .from(kbArticles)
    .where(and(eq(kbArticles.workspaceId, workspaceId), eq(kbArticles.categoryId, categoryId)));
  return row?.articles ?? 0;
}

/**
 * Adds a category at the end of the knowledge base. It starts private: Settings → Help
 * centre makes it public.
 */
export async function createKbCategory(db: Db, workspace: Workspace, input: KbCategoryInput, now: Date): Promise<KbCategory> {
  const categories = await categoryRows(db, workspace.id);
  const name = input.name.trim();
  const row: CategoryRow = {
    id: newId("kc"),
    workspaceId: workspace.id,
    name,
    slug: slugForName(categories, name, null),
    description: input.description.trim(),
    icon: input.icon,
    position: lastPlace(categories),
  };
  await keepPublicCategoriesAsTheyAre(db, workspace, now);
  await runTogether(db, [db.insert(kbCategories).values(row), forgetOldSlug(db, workspace.id, row.slug)]);
  return toKbCategory(row, 0);
}

/** A category that takes a slug another category used to have wins it: that old address stops redirecting. */
function forgetOldSlug(db: Db, workspaceId: Id, slug: string): Statement {
  return db.delete(kbCategoryOldSlugs).where(and(eq(kbCategoryOldSlugs.workspaceId, workspaceId), eq(kbCategoryOldSlugs.slug, slug)));
}

/** Keeps a renamed category's previous slug, so its old help centre address redirects to the new one. */
function keepOldSlug(db: Db, workspaceId: Id, slug: string, categoryId: Id): Statement {
  return db
    .insert(kbCategoryOldSlugs)
    .values({ workspaceId, slug, categoryId })
    .onConflictDoUpdate({ target: [kbCategoryOldSlugs.workspaceId, kbCategoryOldSlugs.slug], set: { categoryId } });
}

/**
 * Renames a category and changes its description and icon. Like an article's, its slug follows
 * the name; the old slug is kept, so links to the category's old address still reach it.
 */
export async function updateKbCategory(db: Db, workspaceId: Id, categoryId: Id, input: KbCategoryInput): Promise<KbCategory> {
  const categories = await categoryRows(db, workspaceId);
  const existing = categories.find((category) => category.id === categoryId);
  if (!existing) {
    throw notFound("category");
  }
  const name = input.name.trim();
  const changes = { name, slug: slugForName(categories, name, categoryId), description: input.description.trim(), icon: input.icon };
  const statements: Statement[] = [
    db
      .update(kbCategories)
      .set(changes)
      .where(and(eq(kbCategories.workspaceId, workspaceId), eq(kbCategories.id, categoryId))),
  ];
  const slugChanged = changes.slug !== existing.slug;
  if (slugChanged) {
    statements.push(forgetOldSlug(db, workspaceId, changes.slug), keepOldSlug(db, workspaceId, existing.slug, categoryId));
  }
  await runTogether(db, statements);
  return toKbCategory({ ...existing, ...changes }, await articlesInCategory(db, workspaceId, categoryId));
}

/** Puts every category in this order: the knowledge base's and the help centre's. */
export async function reorderKbCategories(db: Db, workspaceId: Id, categoryIds: Id[]): Promise<KbCategory[]> {
  const categories = await categoryRows(db, workspaceId);
  if (!sameIds(categoryIds, categories)) {
    throw new RequestError(409, "The categories changed while you were ordering them. Reload the page and try again.");
  }
  const statements: Statement[] = [];
  for (let position = 0; position < categoryIds.length; position += 1) {
    statements.push(
      db
        .update(kbCategories)
        .set({ position })
        .where(and(eq(kbCategories.workspaceId, workspaceId), eq(kbCategories.id, categoryIds[position]))),
    );
  }
  await runTogether(db, statements);
  return listKbCategories(db, workspaceId);
}

/**
 * Deletes an empty category for good, and takes it off the help centre. A category with
 * articles, even in Trash, stays: they would have nowhere to go back to.
 */
export async function deleteKbCategory(db: Db, workspaceId: Id, categoryId: Id, now: Date): Promise<void> {
  await checkCategory(db, workspaceId, categoryId);
  const articles = await articlesInCategory(db, workspaceId, categoryId);
  if (articles > 0) {
    throw new RequestError(409, "This category still has articles, counting any in Trash. Move them to another category or delete them from Trash first.");
  }
  await db.delete(kbCategories).where(and(eq(kbCategories.workspaceId, workspaceId), eq(kbCategories.id, categoryId)));
  await forgetPublicCategory(db, workspaceId, categoryId, now);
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
    position: row.position,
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

/** Every article not in Trash, most recently updated first; or one category's, in its order. */
export async function listKbArticles(db: Db, workspaceId: Id, categoryId: Id | null): Promise<KbArticle[]> {
  const notInTrash = isNull(kbArticles.trashedAt);
  if (!categoryId) {
    return selectArticles(db, workspaceId, notInTrash);
  }
  const articles = await selectArticles(db, workspaceId, and(notInTrash, eq(kbArticles.categoryId, categoryId)));
  return articles.sort(inCategoryOrder);
}

/** Puts a category's articles in this order, drafts included: the knowledge base's, the help centre's and the widget's. */
export async function reorderKbArticles(db: Db, workspaceId: Id, categoryId: Id, articleIds: Id[]): Promise<KbArticle[]> {
  await checkCategory(db, workspaceId, categoryId);
  const articles = await listKbArticles(db, workspaceId, categoryId);
  if (!sameIds(articleIds, articles)) {
    throw new RequestError(409, "The articles in this category changed while you were ordering them. Reload the page and try again.");
  }
  // One statement however many articles there are: json_each's key is an id's place in the list.
  const newOrder = sql`json_each(${JSON.stringify(articleIds)}) AS new_order`;
  await db
    .update(kbArticles)
    .set({ position: sql`(SELECT new_order.key FROM ${newOrder} WHERE new_order.value = kb_articles.id)` })
    .where(and(eq(kbArticles.workspaceId, workspaceId), sql`kb_articles.id IN (SELECT new_order.value FROM ${newOrder})`));
  return listKbArticles(db, workspaceId, categoryId);
}

/** The place after a category's last article, counting any in Trash, which can come back. */
async function lastPlaceInCategory(db: Db, workspaceId: Id, categoryId: Id): Promise<number> {
  const articles = await db
    .select({ position: kbArticles.position })
    .from(kbArticles)
    .where(and(eq(kbArticles.workspaceId, workspaceId), eq(kbArticles.categoryId, categoryId)));
  return lastPlace(articles);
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

/**
 * The article's address on the help centre: its title as a slug. A second
 * article with the same title gets -2, then -3, so every address stays unique.
 */
async function uniqueSlug(db: Db, workspaceId: Id, title: string, articleId: Id): Promise<string> {
  const others = await db
    .select({ slug: kbArticles.slug })
    .from(kbArticles)
    .where(and(eq(kbArticles.workspaceId, workspaceId), ne(kbArticles.id, articleId)));
  const otherSlugs = new Set<string>();
  for (const row of others) {
    otherSlugs.add(row.slug);
  }
  return articleSlug(title, otherSlugs);
}

/** An article of this workspace, in Trash or not, or a 404. */
async function findArticleRow(db: Db, workspaceId: Id, articleId: Id): Promise<ArticleRow> {
  const row = await db.query.kbArticles.findFirst({ where: and(eq(kbArticles.workspaceId, workspaceId), eq(kbArticles.id, articleId)) });
  if (!row) {
    throw notFound("article");
  }
  return row;
}

/** The editor asks for a body before publishing; the server holds the same line. */
function checkPublishable(input: KbArticleInput): void {
  if (input.status === "published" && input.body.trim() === "") {
    throw new RequestError(422, "Write the article body.");
  }
}

/** An article that takes an address another article used to have wins it: that old address stops redirecting. */
function forgetOldArticleSlug(db: Db, workspaceId: Id, slug: string): Statement {
  return db.delete(kbArticleOldSlugs).where(and(eq(kbArticleOldSlugs.workspaceId, workspaceId), eq(kbArticleOldSlugs.slug, slug)));
}

/** Keeps a renamed article's previous slug, so its old help centre address redirects to the new one. */
function keepOldArticleSlug(db: Db, workspaceId: Id, slug: string, articleId: Id): Statement {
  return db
    .insert(kbArticleOldSlugs)
    .values({ workspaceId, slug, articleId })
    .onConflictDoUpdate({ target: [kbArticleOldSlugs.workspaceId, kbArticleOldSlugs.slug], set: { articleId } });
}

/**
 * Creates an article, or updates it when `input.id` is given. The slug
 * follows the title (`shared/slugs.ts`, which the mock uses too); a renamed article keeps its
 * old slug as well, so links to its old address still reach it. A new article's author is the
 * agent saving it; an update keeps the author, the views and the votes. An article new to
 * its category goes last there.
 */
export async function saveKbArticle(db: Db, member: SignedInMember, input: KbArticleInput, now: Date): Promise<KbArticle> {
  checkPublishable(input);
  const workspaceId = member.workspace.id;
  await checkCategory(db, workspaceId, input.categoryId);
  const updatedAt = isoTime(now);

  if (input.id) {
    const existing = await findArticleRow(db, workspaceId, input.id);
    const slug = await uniqueSlug(db, workspaceId, input.title, input.id);
    let position = existing.position;
    if (input.categoryId !== existing.categoryId) {
      position = await lastPlaceInCategory(db, workspaceId, input.categoryId);
    }
    const statements: Statement[] = [
      db
        .update(kbArticles)
        .set({ categoryId: input.categoryId, title: input.title, body: input.body, status: input.status, position, slug, updatedAt })
        .where(and(eq(kbArticles.workspaceId, workspaceId), eq(kbArticles.id, input.id))),
    ];
    if (slug !== existing.slug) {
      statements.push(forgetOldArticleSlug(db, workspaceId, slug), keepOldArticleSlug(db, workspaceId, existing.slug, input.id));
    }
    await runTogether(db, statements);
    return getKbArticle(db, workspaceId, input.id);
  }

  const articleId = newId("ka");
  const slug = await uniqueSlug(db, workspaceId, input.title, articleId);
  const newArticle = db.insert(kbArticles).values({
    id: articleId,
    workspaceId,
    categoryId: input.categoryId,
    title: input.title,
    slug,
    body: input.body,
    status: input.status,
    position: await lastPlaceInCategory(db, workspaceId, input.categoryId),
    authorAgentId: member.agent.id,
    views: 0,
    helpfulCount: 0,
    notHelpfulCount: 0,
    updatedAt,
    trashedAt: null,
  });
  await runTogether(db, [newArticle, forgetOldArticleSlug(db, workspaceId, slug)]);
  return getKbArticle(db, workspaceId, articleId);
}
