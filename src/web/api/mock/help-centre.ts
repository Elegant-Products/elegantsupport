import type {
  HelpCentreArticle,
  HelpCentreArticleSummary,
  HelpCentreCollection,
  HelpCentreCollectionPage,
  HelpCentreSettings,
  HelpCentreSite,
  Id,
  KbArticle,
  KbCategory,
} from "../../../shared/types";
import { stripMarkdown } from "../../../shared/markdown";
import { readStored, writeStored } from "../../lib/storage";
import { helpCentreLink } from "../../help-centre/paths";
import type { HelpCentreSettingsInput } from "../client";
import * as data from "./fixtures";
import { notFound, store } from "./store";
import { notTrashed } from "./trash";

/**
 * The mock's help centre: its settings, and the public site built from the
 * knowledge base. The site only ever sees published articles in public
 * collections, the way the production endpoint will.
 *
 * About the settings:
 *
 * The dashboard opens the help centre in a new tab, and every tab has its own
 * in-memory mock. So the settings an agent saves are kept in this browser,
 * the way appearance is, or the preview tab would show the seeded ones.
 * The address isn't kept: it follows the cloud's custom domain, which resets
 * on reload like the rest of the mock.
 */

const SETTINGS_KEY = "es-mock-help-centre";

/** Self-hosted installs serve the help centre at /help on their own address. So does the dummy. */
function defaultAddress(): string {
  return `${window.location.origin}${helpCentreLink("")}`;
}

function loadSavedSettings(): HelpCentreSettingsInput {
  const raw = readStored(SETTINGS_KEY);
  if (!raw) {
    return structuredClone(data.helpCentreSettings);
  }
  try {
    return { ...structuredClone(data.helpCentreSettings), ...(JSON.parse(raw) as Partial<HelpCentreSettingsInput>) };
  } catch {
    return structuredClone(data.helpCentreSettings);
  }
}

let settings: HelpCentreSettings = { ...loadSavedSettings(), url: defaultAddress() };

export function helpCentreSettings(): HelpCentreSettings {
  return settings;
}

export function saveHelpCentreSettings(input: HelpCentreSettingsInput): HelpCentreSettings {
  settings = { ...input, url: settings.url };
  writeStored(SETTINGS_KEY, JSON.stringify(input));
  return settings;
}

/** The cloud's custom domain moves the help centre to its own host once it is live; removing it moves the help centre back. */
export function setHelpCentreHost(hostname: string | null): void {
  if (hostname === null) {
    settings = { ...settings, url: defaultAddress() };
    return;
  }
  settings = { ...settings, url: `https://${hostname}` };
}

/**
 * The address the dashboard opens for a help-centre page, given its path
 * from helpCentrePaths. Production goes to the help centre's own address
 * (settings.url); the dummy has no such host, so it opens its /help route.
 */
export function helpCentreHref(current: HelpCentreSettings, path: string): string {
  // Only the production client needs the address; the dummy always opens its own route.
  void current;
  return helpCentreLink(path);
}

// ---------- The public site ----------

const EXCERPT_LENGTH = 160;
const RELATED_COUNT = 3;
const MIN_SEARCH_LENGTH = 2;

/** "Was this helpful?" answers, by article id. Nothing shows them yet; the backend will report on them. */
const votes = new Map<Id, { helpful: number; notHelpful: number }>();

function isPublicCategory(categoryId: Id): boolean {
  return settings.publicCategoryIds.includes(categoryId);
}

/** Published, not in Trash, and in a public collection. */
function publicArticles(): KbArticle[] {
  const visible: KbArticle[] = [];
  for (const article of notTrashed(store.kbArticles)) {
    if (article.status === "published" && isPublicCategory(article.categoryId)) {
      visible.push(article);
    }
  }
  return visible;
}

function mostReadFirst(articles: KbArticle[]): KbArticle[] {
  return [...articles].sort((a, b) => b.views - a.views);
}

function articlesIn(categoryId: Id): KbArticle[] {
  const inCategory: KbArticle[] = [];
  for (const article of publicArticles()) {
    if (article.categoryId === categoryId) {
      inCategory.push(article);
    }
  }
  return inCategory;
}

function findCategory(categoryId: Id): KbCategory {
  return store.kbCategories.find((category) => category.id === categoryId) ?? notFound("collection");
}

function presentCollection(category: KbCategory): HelpCentreCollection {
  return {
    id: category.id,
    slug: category.slug,
    name: category.name,
    description: category.description,
    icon: category.icon,
    articleCount: articlesIn(category.id).length,
  };
}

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

/** How much text to show before a search match, so the match reads in context. */
const CONTEXT_BEFORE_MATCH = 60;

/** An excerpt with the match near its start, or, when the match is near the end, the article's last words. */
function excerptAround(text: string, matchIndex: number): string {
  const latestStart = Math.max(text.length - EXCERPT_LENGTH, 0);
  const start = Math.min(Math.max(matchIndex - CONTEXT_BEFORE_MATCH, 0), latestStart);
  return excerptFrom(text, start);
}

function summarise(article: KbArticle, excerpt: string): HelpCentreArticleSummary {
  const category = findCategory(article.categoryId);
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

function summariseFromStart(article: KbArticle): HelpCentreArticleSummary {
  return summarise(article, excerptFrom(plainText(article.body), 0));
}

export function helpCentreSite(): HelpCentreSite {
  const collections: HelpCentreCollection[] = [];
  for (const category of store.kbCategories) {
    const collection = presentCollection(category);
    if (isPublicCategory(category.id) && collection.articleCount > 0) {
      collections.push(collection);
    }
  }
  return {
    enabled: settings.enabled,
    title: settings.title,
    intro: settings.intro,
    contactUs: settings.contactUs,
    url: settings.url,
    workspaceName: store.workspace.name,
    brandColor: store.workspace.brandColor,
    logoUrl: store.workspace.logoUrl,
    collections,
  };
}

export function helpCentreCollection(slug: string): HelpCentreCollectionPage {
  const category = store.kbCategories.find((candidate) => candidate.slug === slug && isPublicCategory(candidate.id));
  if (!category) {
    return notFound("collection");
  }
  return { collection: presentCollection(category), articles: mostReadFirst(articlesIn(category.id)).map(summariseFromStart) };
}

export function helpCentreArticle(slug: string): HelpCentreArticle {
  const article = publicArticles().find((candidate) => candidate.slug === slug) ?? notFound("article");
  article.views += 1;
  const related: HelpCentreArticleSummary[] = [];
  for (const other of mostReadFirst(articlesIn(article.categoryId))) {
    if (other.id !== article.id && related.length < RELATED_COUNT) {
      related.push(summariseFromStart(other));
    }
  }
  return { ...summariseFromStart(article), body: article.body, related };
}

function searchWords(query: string): string[] {
  return query
    .toLowerCase()
    .split(/\s+/)
    .filter((word) => word.length >= MIN_SEARCH_LENGTH);
}

interface SearchMatch {
  article: KbArticle;
  score: number;
  excerptStart: number;
}

/** How well an article matches: 3 for each word in the title, 1 for each only in the text. Null when a word is missing. */
function matchArticle(article: KbArticle, words: string[]): SearchMatch | null {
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
    score += inTitle ? 3 : 1;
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

export function searchHelpCentre(query: string): HelpCentreArticleSummary[] {
  const words = searchWords(query);
  if (words.length === 0) {
    return [];
  }
  const matches: SearchMatch[] = [];
  for (const article of publicArticles()) {
    const match = matchArticle(article, words);
    if (match) {
      matches.push(match);
    }
  }
  matches.sort(bestMatchFirst);
  return matches.map((match) => summarise(match.article, excerptAround(plainText(match.article.body), match.excerptStart)));
}

export function rateHelpCentreArticle(articleId: Id, helpful: boolean): void {
  const article = publicArticles().find((candidate) => candidate.id === articleId) ?? notFound("article");
  const tally = votes.get(article.id) ?? { helpful: 0, notHelpful: 0 };
  if (helpful) {
    tally.helpful += 1;
  } else {
    tally.notHelpful += 1;
  }
  votes.set(article.id, tally);
}
