import type { Id, KbArticle, WidgetArticle, WidgetArticleSummary } from "../../shared/types";
import { stripMarkdown } from "../../shared/markdown";
import { matchArticles } from "../../shared/widget";
import type { WidgetAnswer, WidgetChatMode, WidgetSource } from "./widget-source";

/**
 * The dashboard's preview of the widget: articles from the knowledge base the
 * dashboard already loaded, an answer made from the best-matching article, and a
 * contact form that sends nothing.
 */

const ANSWER_SOURCES = 2;

function summaryOf(article: KbArticle): WidgetArticleSummary {
  return { id: article.id, title: article.title };
}

function summariesOf(articles: KbArticle[]): WidgetArticleSummary[] {
  const summaries: WidgetArticleSummary[] = [];
  for (const article of articles) {
    summaries.push(summaryOf(article));
  }
  return summaries;
}

/** The first two sentences of an article, without Markdown symbols. */
function summarise(body: string): string {
  const plain = stripMarkdown(body).replace(/\s+/g, " ").trim();
  const sentences = plain.match(/[^.!?]+[.!?]/g) ?? [plain];
  return sentences.slice(0, 2).join(" ").trim();
}

function previewAnswer(articles: KbArticle[], question: string): WidgetAnswer {
  const sources = matchArticles(articles, question).slice(0, ANSWER_SOURCES);
  const firstSource = sources[0];
  if (!firstSource) {
    return { text: null, sources: [] };
  }
  return { text: summarise(firstSource.body), sources: summariesOf(sources) };
}

function findArticle(articles: KbArticle[], articleId: Id): Promise<WidgetArticle> {
  const article = articles.find((candidate) => candidate.id === articleId);
  if (!article) {
    return Promise.reject(new Error("That article isn't published."));
  }
  return Promise.resolve({ id: article.id, title: article.title, body: article.body });
}

export function createPreviewSource(articles: KbArticle[], chat: WidgetChatMode): WidgetSource {
  const published = articles.filter((article) => article.status === "published");
  return {
    suggestArticles: (question) => Promise.resolve(summariesOf(matchArticles(published, question))),
    getArticle: (articleId) => findArticle(published, articleId),
    answer: (question) => Promise.resolve(previewAnswer(published, question)),
    sendMessage: () => Promise.resolve(),
    canAttachFiles: true,
    chat,
  };
}
