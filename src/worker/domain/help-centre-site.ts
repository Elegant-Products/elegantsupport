import { and, asc, eq, isNull, sql } from "drizzle-orm";
import { searchHelpArticles, type SearchableArticle, type SearchIndexArticle } from "../../shared/help-centre-search";
import { inCategoryOrder } from "../../shared/knowledge-base";
import { excerptAround, plainText } from "../../shared/search";
import type {
  HelpCentreArticle,
  HelpCentreArticleSummary,
  HelpCentreCollection,
  HelpCentreCollectionPage,
  HelpCentreMenuCollection,
  HelpCentreSettingsInput,
  HelpCentreSite,
  Id,
  Workspace,
} from "../../shared/types";
import type { Db } from "../db/client";
import { kbArticleOldSlugs, kbArticles, kbCategories, kbCategoryOldSlugs, workspaces } from "../db/schema";
import { notFound } from "../lib/errors";
import { readHelpCentreSettings } from "./help-centre-settings";
import { toWorkspace } from "./workspace";

/**
 * The public help centre's data: only ever published articles, not in Trash,
 * in public collections. Drafts, Trash and private categories never reach it.
 * The pages in help-centre/ render it; nothing here needs a signed-in agent.
 */

type ArticleRow = typeof kbArticles.$inferSelect;
type CategoryRow = typeof kbCategories.$inferSelect;

const RELATED_COUNT = 3;

/**
 * The install's first workspace. The open app runs one workspace per install, so its
 * help centre is this one's (extensions.ts → HelpCentreHosting). A hosted edition with
 * many workspaces picks it by the request's host instead.
 */
export async function findOldestWorkspace(db: Db): Promise<Workspace | null> {
  const row = await db.query.workspaces.findFirst({ orderBy: [asc(workspaces.createdAt), asc(workspaces.id)] });
  if (!row) {
    return null;
  }
  return toWorkspace(row);
}

/** What every page reads first: the settings and the public collections, with what's in them. */
export interface PublicHelpCentre {
  workspace: Workspace;
  settings: HelpCentreSettingsInput;
  /** Every public category, in the knowledge base's order, even an empty one; only the home page hides the empty ones. */
  categories: CategoryRow[];
  /** Every public article, most read first: what search and the AI teammate go by. Lists of a category's articles follow its own order (articlesIn). */
  articles: ArticleRow[];
}

function byPosition(a: CategoryRow, b: CategoryRow): number {
  return a.position - b.position;
}

function mostReadFirst(a: ArticleRow, b: ArticleRow): number {
  return b.views - a.views;
}

/**
 * Every page waits for this, so its reads go to the database together, not one after
 * another. That is why it reads private categories and their articles too, and drops them here.
 */
export async function loadPublicHelpCentre(db: Db, workspace: Workspace): Promise<PublicHelpCentre> {
  const [settings, allCategories, publishedArticles] = await Promise.all([
    readHelpCentreSettings(db, workspace),
    db.select().from(kbCategories).where(eq(kbCategories.workspaceId, workspace.id)),
    db
      .select()
      .from(kbArticles)
      .where(and(eq(kbArticles.workspaceId, workspace.id), eq(kbArticles.status, "published"), isNull(kbArticles.trashedAt))),
  ]);
  const publicIds = new Set(settings.publicCategoryIds);
  const categories = allCategories.filter((category) => publicIds.has(category.id));
  const articles = publishedArticles.filter((article) => publicIds.has(article.categoryId));
  categories.sort(byPosition);
  articles.sort(mostReadFirst);
  return { workspace, settings, categories, articles };
}

// ---------- Collections ----------

/** One category's public articles, in the order the knowledge base gives them. */
function articlesIn(help: PublicHelpCentre, categoryId: Id): ArticleRow[] {
  const inCategory: ArticleRow[] = [];
  for (const article of help.articles) {
    if (article.categoryId === categoryId) {
      inCategory.push(article);
    }
  }
  return inCategory.sort(inCategoryOrder);
}

function presentCollection(help: PublicHelpCentre, category: CategoryRow): HelpCentreCollection {
  return {
    id: category.id,
    slug: category.slug,
    name: category.name,
    description: category.description,
    icon: category.icon,
    articleCount: articlesIn(help, category.id).length,
  };
}

/** The site's frame and home page: public collections with at least one published article. */
export function presentSite(help: PublicHelpCentre, address: string): HelpCentreSite {
  const collections: HelpCentreCollection[] = [];
  for (const category of help.categories) {
    const collection = presentCollection(help, category);
    if (collection.articleCount > 0) {
      collections.push(collection);
    }
  }
  return {
    enabled: help.settings.enabled,
    title: help.settings.title,
    intro: help.settings.intro,
    contactUs: help.settings.contactUs,
    url: address,
    workspaceName: help.workspace.name,
    brandColor: help.workspace.brandColor,
    logoUrl: help.workspace.logoUrl,
    collections,
  };
}

/** The side menu of collection and article pages: every collection with a published article, and those articles. */
export function presentMenu(help: PublicHelpCentre): HelpCentreMenuCollection[] {
  const menu: HelpCentreMenuCollection[] = [];
  for (const category of help.categories) {
    const articles = articlesIn(help, category.id).map((article) => ({ slug: article.slug, title: article.title }));
    if (articles.length > 0) {
      menu.push({ slug: category.slug, name: category.name, articles });
    }
  }
  return menu;
}

// ---------- Excerpts ----------
// The dashboard's search rules (shared/search.ts): Markdown as plain text, and
// about 120 characters around the first match, or from the start.

function findCategory(help: PublicHelpCentre, categoryId: Id): CategoryRow {
  const category = help.categories.find((candidate) => candidate.id === categoryId);
  if (!category) {
    throw notFound("collection");
  }
  return category;
}

function summarise(help: PublicHelpCentre, article: ArticleRow, excerpt: string): HelpCentreArticleSummary {
  const category = findCategory(help, article.categoryId);
  return {
    id: article.id,
    slug: article.slug,
    title: article.title,
    excerpt,
    updatedAt: article.updatedAt,
    collectionSlug: category.slug,
    collectionName: category.name,
  };
}

function summariseFromStart(help: PublicHelpCentre, article: ArticleRow): HelpCentreArticleSummary {
  return summarise(help, article, excerptAround(plainText(article.body), ""));
}

// ---------- Pages ----------

/** /collections/:slug: a public collection and its articles, in its order. Null when there's no public collection at that address. */
export function findCollectionPage(help: PublicHelpCentre, slug: string): HelpCentreCollectionPage | null {
  const category = help.categories.find((candidate) => candidate.slug === slug);
  if (!category) {
    return null;
  }
  const articles: HelpCentreArticleSummary[] = [];
  for (const article of articlesIn(help, category.id)) {
    articles.push(summariseFromStart(help, article));
  }
  return { collection: presentCollection(help, category), articles };
}

/**
 * The current slug of a public collection that used to be at this address before it was
 * renamed, so the help centre can redirect there. Null when no public collection had it.
 */
export async function findRenamedCollectionSlug(db: Db, help: PublicHelpCentre, oldSlug: string): Promise<string | null> {
  const [row] = await db
    .select({ categoryId: kbCategoryOldSlugs.categoryId })
    .from(kbCategoryOldSlugs)
    .where(and(eq(kbCategoryOldSlugs.workspaceId, help.workspace.id), eq(kbCategoryOldSlugs.slug, oldSlug)));
  if (!row) {
    return null;
  }
  const category = help.categories.find((candidate) => candidate.id === row.categoryId);
  return category?.slug ?? null;
}

/** /articles/:slug: the article and up to three others from its collection, in its order. Null when no public article has that address. */
export function findArticlePage(help: PublicHelpCentre, slug: string): HelpCentreArticle | null {
  const article = help.articles.find((candidate) => candidate.slug === slug);
  if (!article) {
    return null;
  }
  const related: HelpCentreArticleSummary[] = [];
  for (const other of articlesIn(help, article.categoryId)) {
    if (other.id !== article.id && related.length < RELATED_COUNT) {
      related.push(summariseFromStart(help, other));
    }
  }
  return { ...summariseFromStart(help, article), body: article.body, related };
}

/**
 * The current slug of a public article that used to be at this address before it was
 * renamed, so the help centre can redirect there. Null when no public article had it.
 */
export async function findRenamedArticleSlug(db: Db, help: PublicHelpCentre, oldSlug: string): Promise<string | null> {
  const [row] = await db
    .select({ articleId: kbArticleOldSlugs.articleId })
    .from(kbArticleOldSlugs)
    .where(and(eq(kbArticleOldSlugs.workspaceId, help.workspace.id), eq(kbArticleOldSlugs.slug, oldSlug)));
  if (!row) {
    return null;
  }
  const article = help.articles.find((candidate) => candidate.id === row.articleId);
  return article?.slug ?? null;
}

/** A reader opened the article, like the knowledge base's view count. */
export async function countArticleView(db: Db, workspaceId: Id, articleId: Id): Promise<void> {
  await db
    .update(kbArticles)
    .set({ views: sql`${kbArticles.views} + 1` })
    .where(and(eq(kbArticles.workspaceId, workspaceId), eq(kbArticles.id, articleId)));
}

// ---------- Sitemap ----------

interface SitemapPage {
  slug: string;
  /** When the page last changed; for a collection, its newest article's change. */
  updatedAt: string;
}

export interface SitemapPages {
  /** The home page's last change. Null while nothing is published. */
  updatedAt: string | null;
  collections: SitemapPage[];
  articles: SitemapPage[];
}

/** The newest change among these articles; null when there are none. ISO times sort as text. */
function newestChange(articles: ArticleRow[]): string | null {
  let newest: string | null = null;
  for (const article of articles) {
    if (newest === null || article.updatedAt > newest) {
      newest = article.updatedAt;
    }
  }
  return newest;
}

/** What the sitemap lists: every public collection with a published article, and every public article. */
export function listSitemapPages(help: PublicHelpCentre): SitemapPages {
  const collections: SitemapPage[] = [];
  for (const category of help.categories) {
    const updatedAt = newestChange(articlesIn(help, category.id));
    if (updatedAt !== null) {
      collections.push({ slug: category.slug, updatedAt });
    }
  }
  const articles = help.articles.map((article) => ({ slug: article.slug, updatedAt: article.updatedAt }));
  return { updatedAt: newestChange(help.articles), collections, articles };
}

// ---------- Search ----------

/** A public article with its text as readers see it, ready to search. */
interface SearchableRow extends SearchableArticle {
  row: ArticleRow;
}

/** Most read first, which decides between equal matches. */
function searchableRows(help: PublicHelpCentre): SearchableRow[] {
  return help.articles.map((row) => ({ row, title: row.title, text: plainText(row.body) }));
}

/**
 * Articles that contain every word of the query, best match first, each with
 * the text around its first match (shared/help-centre-search.ts).
 */
export function searchArticles(help: PublicHelpCentre, query: string): HelpCentreArticleSummary[] {
  const results = searchHelpArticles(searchableRows(help), query);
  return results.map((result) => summarise(help, result.article.row, result.excerpt));
}

/** Every public article for the search box to search in the browser, in the same order the results page reads them. */
export function buildSearchIndex(help: PublicHelpCentre, articleUrl: (slug: string) => string): SearchIndexArticle[] {
  return searchableRows(help).map(({ row, title, text }) => ({
    url: articleUrl(row.slug),
    title,
    collection: findCategory(help, row.categoryId).name,
    text: text.replace(/\s+/g, " ").trim(),
  }));
}

// ---------- "Was this helpful?" ----------

/** Adds one reader's answer to an article's count, which the knowledge base shows agents. The caller found the article on the help centre. */
export async function recordHelpfulVote(db: Db, workspaceId: Id, articleId: Id, helpful: boolean): Promise<void> {
  const isThisArticle = and(eq(kbArticles.workspaceId, workspaceId), eq(kbArticles.id, articleId));
  if (helpful) {
    await db
      .update(kbArticles)
      .set({ helpfulCount: sql`${kbArticles.helpfulCount} + 1` })
      .where(isThisArticle);
    return;
  }
  await db
    .update(kbArticles)
    .set({ notHelpfulCount: sql`${kbArticles.notHelpfulCount} + 1` })
    .where(isThisArticle);
}
