import { excerptAround, SEARCH_MIN_LENGTH } from "./search";

/**
 * How the help centre searches, shared by the results page (rendered by the
 * Worker) and the matches that drop down under the search box (found in the
 * browser), so both list the same articles in the same order.
 */

/** The part of an article a search reads. */
export interface SearchableArticle {
  title: string;
  /** The article as plain text (plainText in search.ts). */
  text: string;
}

/** One article in the search index the browser loads (/help/search/index.json). */
export interface SearchIndexArticle extends SearchableArticle {
  url: string;
  collection: string;
}

export interface SearchResult<Article> {
  article: Article;
  /** About 120 characters around the first word found in the text. */
  excerpt: string;
}

export function searchWords(query: string): string[] {
  const words: string[] = [];
  for (const word of query.toLowerCase().split(/\s+/)) {
    if (word.length >= SEARCH_MIN_LENGTH) {
      words.push(word);
    }
  }
  return words;
}

interface ArticleMatch {
  score: number;
  /** The first word found in the text, which the excerpt centres on. */
  excerptWord: string;
}

/** How well an article matches: 3 for each word in the title, 1 for each only in the text. Null when a word is missing. */
function matchArticle(article: SearchableArticle, words: string[]): ArticleMatch | null {
  const title = article.title.toLowerCase();
  const text = article.text.toLowerCase();
  let score = 0;
  let excerptWord = "";
  for (const word of words) {
    const inTitle = title.includes(word);
    const inText = text.includes(word);
    if (!inTitle && !inText) {
      return null;
    }
    if (inTitle) {
      score += 3;
    } else {
      score += 1;
    }
    if (excerptWord === "" && inText) {
      excerptWord = word;
    }
  }
  return { score, excerptWord };
}

/**
 * The articles that contain every word of the query, best match first. Equal
 * matches keep the order they came in, which is most read first.
 */
export function searchHelpArticles<Article extends SearchableArticle>(articles: Article[], query: string): SearchResult<Article>[] {
  const words = searchWords(query);
  if (words.length === 0) {
    return [];
  }
  const matches: Array<{ article: Article; match: ArticleMatch }> = [];
  for (const article of articles) {
    const match = matchArticle(article, words);
    if (match) {
      matches.push({ article, match });
    }
  }
  matches.sort((a, b) => b.match.score - a.match.score);
  return matches.map(({ article, match }) => ({ article, excerpt: excerptAround(article.text, match.excerptWord) }));
}
