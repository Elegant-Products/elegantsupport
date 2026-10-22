import { eq } from "drizzle-orm";
import { helpCentrePaths } from "../../shared/help-centre";
import { plainText } from "../../shared/search";
import type { Id } from "../../shared/types";
import type { Db } from "../db/client";
import { workspaces } from "../db/schema";
import { helpCentreAddress } from "../domain/help-centre-settings";
import { loadPublicHelpCentre } from "../domain/help-centre-site";
import { toWorkspace } from "../domain/workspace";

/**
 * The articles the AI teammate answers from: the help centre's own (published, not in
 * Trash, in a public collection), so every answer is something the customer could read
 * themselves, and every source it cites opens for them. Private collections stay internal.
 *
 * Retrieval is keyword matching, like the help centre's search. A help centre holds tens
 * or hundreds of articles, so scoring them in the Worker is quick, and the model reads
 * the few best and decides whether they really answer. Embeddings (Workers AI and a
 * Vectorize index) would find paraphrases better, but need another binding to deploy and
 * an index kept in step with every article edit; they are the step up if keyword
 * matching misses too often.
 */

export interface KnowledgeArticle {
  id: Id;
  title: string;
  /** Markdown. */
  body: string;
  /** The article on the help centre. */
  url: string;
}

/** How many articles go to the model with one question. */
const MAX_ARTICLES = 3;
/** One word from the question in the title (3), or two in the text (1 each). */
const MIN_SCORE = 2;
const TITLE_SCORE = 3;
const TEXT_SCORE = 1;
/** Words this short ("is", "my") say nothing about the topic. */
const MIN_WORD_LENGTH = 3;
/** Common English words that would match nearly every article. */
const STOP_WORDS = new Set(
  `the and for you your are was were but not can cant could would should will with this that these those there their them they have has had how what when where which who why
   does did doesn don any all our out get got just from into about after before please thanks thank hello hey help need want still also some its it's i'm since able here too very`.split(
    /\s+/,
  ),
);

/** The workspace's help-centre articles, most read first, each with its address on this install. */
export async function loadHelpCentreArticles(db: Db, workspaceId: Id, appUrl: string): Promise<KnowledgeArticle[]> {
  const row = await db.query.workspaces.findFirst({ where: eq(workspaces.id, workspaceId) });
  if (!row) {
    return [];
  }
  const help = await loadPublicHelpCentre(db, toWorkspace(row));
  const address = await helpCentreAddress(db, workspaceId, appUrl);
  const articles: KnowledgeArticle[] = [];
  for (const article of help.articles) {
    articles.push({ id: article.id, title: article.title, body: article.body, url: `${address}${helpCentrePaths.article(article.slug)}` });
  }
  return articles;
}

/** The words in the text worth matching: lower-case, each once, without short and common words. */
export function topicWords(text: string): string[] {
  const words = new Set<string>();
  for (const word of text.toLowerCase().split(/[^\p{L}\p{N}']+/u)) {
    if (word.length >= MIN_WORD_LENGTH && !STOP_WORDS.has(word)) {
      words.add(word);
    }
  }
  return [...words];
}

function scoreArticle(article: KnowledgeArticle, words: string[]): number {
  const title = article.title.toLowerCase();
  const text = plainText(article.body).toLowerCase();
  let score = 0;
  for (const word of words) {
    if (title.includes(word)) {
      score += TITLE_SCORE;
    } else if (text.includes(word)) {
      score += TEXT_SCORE;
    }
  }
  return score;
}

interface ScoredArticle {
  article: KnowledgeArticle;
  score: number;
}

/** Up to three articles that share enough words with the text, best first; between equal scores, the most read. */
export function findRelevantArticles(articles: KnowledgeArticle[], text: string): KnowledgeArticle[] {
  const words = topicWords(text);
  const scored: ScoredArticle[] = [];
  for (const article of articles) {
    const score = scoreArticle(article, words);
    if (score >= MIN_SCORE) {
      scored.push({ article, score });
    }
  }
  // A stable sort keeps the most read first among equal scores.
  scored.sort((a, b) => b.score - a.score);
  const best: KnowledgeArticle[] = [];
  for (const entry of scored.slice(0, MAX_ARTICLES)) {
    best.push(entry.article);
  }
  return best;
}
