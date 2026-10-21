import type { KbArticle } from "../../shared/types";

/** How the widget preview finds articles for a question and shows them as plain text. */

/** Words this short ("a", "is", "my") are left out when matching. */
const MIN_WORD_LENGTH = 3;
const MAX_MATCHES = 4;
const MAX_POPULAR = 3;

/** Up to 4 articles whose title or body share a word with the question; the 3 most viewed when there's no question yet. */
export function matchArticles(articles: KbArticle[], question: string): KbArticle[] {
  const words = question
    .toLowerCase()
    .split(/\W+/)
    .filter((word) => word.length >= MIN_WORD_LENGTH);
  if (words.length === 0) {
    return [...articles].sort((a, b) => b.views - a.views).slice(0, MAX_POPULAR);
  }
  const matches: KbArticle[] = [];
  for (const article of articles) {
    const text = `${article.title} ${article.body}`.toLowerCase();
    if (words.some((word) => text.includes(word))) {
      matches.push(article);
    }
  }
  return matches.slice(0, MAX_MATCHES);
}

/** Article text without the Markdown symbols the preview can't show: bold, code and headings. */
export function stripMarkdown(markdown: string): string {
  return markdown.replace(/\*\*|`|#+ /g, "");
}
