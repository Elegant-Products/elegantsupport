import { and, asc, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { MIN_HELP_CENTRE_SEARCH_LENGTH } from "../../shared/help-centre";
import { stripMarkdown } from "../../shared/markdown";
import type {
  HelpCentreArticle,
  HelpCentreArticleSummary,
  HelpCentreCollection,
  HelpCentreCollectionPage,
  HelpCentreSettingsInput,
  HelpCentreSite,
  Id,
  Workspace,
} from "../../shared/types";
import type { Db } from "../db/client";
import { kbArticles, kbCategories, workspaces } from "../db/schema";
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

const EXCERPT_LENGTH = 160;
const RELATED_COUNT = 3;
/** How much text to show before a search match, so the match reads in context. */
const CONTEXT_BEFORE_MATCH = 60;

/**
 * The workspace whose help centre this install serves. The open app runs one
 * workspace per install, so it is the install's first. A hosted edition with
 * many workspaces picks it by the request's host instead.
 */
export async function findHelpCentreWorkspace(db: Db): Promise<Workspace | null> {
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
  /** Every public article, most read first. */
  articles: ArticleRow[];
}

export async function loadPublicHelpCentre(db: Db, workspace: Workspace): Promise<PublicHelpCentre> {
  const settings = await readHelpCentreSettings(db, workspace);
  if (settings.publicCategoryIds.length === 0) {
    return { workspace, settings, categories: [], articles: [] };
  }
  const categories = await db
    .select()
    .from(kbCategories)
    .where(and(eq(kbCategories.workspaceId, workspace.id), inArray(kbCategories.id, settings.publicCategoryIds)))
    .orderBy(kbCategories.position);
  const articles = await db
    .select()
    .from(kbArticles)
    .where(
      and(
        eq(kbArticles.workspaceId, workspace.id),
        eq(kbArticles.status, "published"),
        isNull(kbArticles.trashedAt),
        inArray(kbArticles.categoryId, settings.publicCategoryIds),
      ),
    )
    .orderBy(desc(kbArticles.views));
  return { workspace, settings, categories, articles };
}

// ---------- Collections ----------

function articlesIn(help: PublicHelpCentre, categoryId: Id): ArticleRow[] {
  const inCategory: ArticleRow[] = [];
  for (const article of help.articles) {
    if (article.categoryId === categoryId) {
      inCategory.push(article);
    }
  }
  return inCategory;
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

// ---------- Excerpts ----------

/** The article as one line of plain text. */
function plainText(markdown: string): string {
  return stripMarkdown(markdown).replace(/\s+/g, " ").trim();
}

/** Up to EXCERPT_LENGTH characters from `start`, cut at a word, with … where text was left out. */
function excerptFrom(text: string, start: number): string {
  let from = start;
  if (from > 0) {
    from = text.lastIndexOf(" ", from) + 1;
  }
  let excerpt = text.slice(from, from + EXCERPT_LENGTH);
  if (from + EXCERPT_LENGTH < text.length) {
    excerpt = `${excerpt.slice(0, excerpt.lastIndexOf(" "))}…`;
  }
  if (from > 0) {
    excerpt = `…${excerpt}`;
  }
  return excerpt;
}

/** An excerpt with the match near its start, or, when the match is near the end, the article's last words. */
function excerptAround(text: string, matchIndex: number): string {
  const latestStart = Math.max(text.length - EXCERPT_LENGTH, 0);
  const start = Math.min(Math.max(matchIndex - CONTEXT_BEFORE_MATCH, 0), latestStart);
  return excerptFrom(text, start);
}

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
  return summarise(help, article, excerptFrom(plainText(article.body), 0));
}

// ---------- Pages ----------

/** /collections/:slug: a public collection and its articles, most read first. Null when there's no public collection at that address. */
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

/** /articles/:slug: the article and up to three others from its collection, most read first. Null when no public article has that address. */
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

/** A reader opened the article, like the knowledge base's view count. */
export async function countArticleView(db: Db, workspaceId: Id, articleId: Id): Promise<void> {
  await db
    .update(kbArticles)
    .set({ views: sql`${kbArticles.views} + 1` })
    .where(and(eq(kbArticles.workspaceId, workspaceId), eq(kbArticles.id, articleId)));
}

// ---------- Search ----------

export function searchWords(query: string): string[] {
  const words: string[] = [];
  for (const word of query.toLowerCase().split(/\s+/)) {
    if (word.length >= MIN_HELP_CENTRE_SEARCH_LENGTH) {
      words.push(word);
    }
  }
  return words;
}

interface SearchMatch {
  article: ArticleRow;
  score: number;
  excerptStart: number;
}

/** How well an article matches: 3 for each word in the title, 1 for each only in the text. Null when a word is missing. */
function matchArticle(article: ArticleRow, words: string[]): SearchMatch | null {
  const title = article.title.toLowerCase();
  const text = plainText(article.body).toLowerCase();
  let score = 0;
  let excerptStart = -1;
  for (const word of words) {
    const inTitle = title.includes(word);
    const textIndex = text.indexOf(word);
    if (!inTitle && textIndex === -1) {
      return null;
    }
    if (inTitle) {
      score += 3;
    } else {
      score += 1;
    }
    if (excerptStart === -1 && textIndex !== -1) {
      excerptStart = textIndex;
    }
  }
  return { article, score, excerptStart: Math.max(excerptStart, 0) };
}

/** Higher score first; between equal scores, the most read article first. */
function bestMatchFirst(a: SearchMatch, b: SearchMatch): number {
  if (a.score !== b.score) {
    return b.score - a.score;
  }
  return b.article.views - a.article.views;
}

/**
 * Articles that contain every word of the query, best match first, each with
 * the text around its first match. A help centre holds tens or hundreds of
 * articles, so matching them in the Worker is quick and keeps the mock's rules.
 */
export function searchArticles(help: PublicHelpCentre, query: string): HelpCentreArticleSummary[] {
  const words = searchWords(query);
  if (words.length === 0) {
    return [];
  }
  const matches: SearchMatch[] = [];
  for (const article of help.articles) {
    const match = matchArticle(article, words);
    if (match) {
      matches.push(match);
    }
  }
  matches.sort(bestMatchFirst);
  const results: HelpCentreArticleSummary[] = [];
  for (const match of matches) {
    results.push(summarise(help, match.article, excerptAround(plainText(match.article.body), match.excerptStart)));
  }
  return results;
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
