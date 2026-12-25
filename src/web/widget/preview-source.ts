import type { Id, KbArticle, KbCategory, WidgetArticle, WidgetArticleSummary } from "../../shared/types";
import { stripMarkdown } from "../../shared/markdown";
import { groupIntoCollections, matchArticles } from "../../shared/widget";
import { parseArticleMarkdown } from "../components/parse-article";
import type { ChatOpening } from "./chat-conversation";
import { startLiveChat } from "./start-live-chat";
import type { AnswerSource, LiveWidget, WidgetAnswer, WidgetContactForm, WidgetSource } from "./widget-source";

/**
 * The dashboard's preview of the widget: articles from the knowledge base the
 * dashboard already loaded, and a form that sends nothing. The AI answer
 * and the chat are simulated, except on the demo page against the Worker, which
 * passes `live` and uses the real ones.
 */

const ANSWER_SOURCES = 2;

function summariesOf(articles: KbArticle[]): WidgetArticleSummary[] {
  const summaries: WidgetArticleSummary[] = [];
  for (const article of articles) {
    summaries.push({ id: article.id, title: article.title });
  }
  return summaries;
}

/**
 * The first two sentences of an article, without Markdown symbols. A sentence ends at ".", "!"
 * or "?" followed by a space, so a full stop inside ".test" or "4.1.2" doesn't end one.
 */
function summarise(body: string): string {
  const plain = stripMarkdown(body).replace(/\s+/g, " ").trim();
  const sentences = plain.split(/(?<=[.!?])\s+/);
  return sentences.slice(0, 2).join(" ").trim();
}

/** The simulated answer: the best-matching article's first sentences. Its sources open nothing in the preview. */
function simulatedAnswer(articles: KbArticle[], question: string): WidgetAnswer {
  const matches = matchArticles(articles, question).slice(0, ANSWER_SOURCES);
  const first = matches[0];
  if (!first) {
    return { answer: null, sources: [] };
  }
  const sources: AnswerSource[] = [];
  for (const article of matches) {
    sources.push({ id: article.id, title: article.title, url: null });
  }
  return { answer: summarise(first.body), sources };
}

function findArticle(articles: KbArticle[], articleId: Id): Promise<WidgetArticle> {
  const article = articles.find((candidate) => candidate.id === articleId);
  if (!article) {
    return Promise.reject(new Error("That article isn't published."));
  }
  return Promise.resolve({ id: article.id, title: article.title, body: parseArticleMarkdown(article.body) });
}

/** The knowledge base the dashboard loaded, and which of its categories customers can see. */
export interface PreviewKnowledge {
  articles: KbArticle[];
  categories: KbCategory[];
  publicCategoryIds: Id[];
}

interface PreviewSourceOptions {
  /** The Worker's real AI answer and chat (the demo page against the Worker); null simulates both. */
  live: LiveWidget | null;
  /** The teammate who joins a simulated chat. */
  teammateName: string;
}

/** The form starts a chat with a made-up teammate, or a real one on the demo page against the Worker. */
function startChat({ live, teammateName }: PreviewSourceOptions, form: WidgetContactForm): Promise<ChatOpening> {
  if (live) {
    return startLiveChat(live, form);
  }
  return Promise.resolve({ kind: "simulated", teammateName, message: form.message });
}

export function createPreviewSource(knowledge: PreviewKnowledge, options: PreviewSourceOptions): WidgetSource {
  const { publicCategoryIds } = knowledge;
  const published = knowledge.articles.filter((article) => article.status === "published" && publicCategoryIds.includes(article.categoryId));
  const categories = knowledge.categories.filter((category) => publicCategoryIds.includes(category.id));
  const live = options.live;
  let answer = (question: string) => Promise.resolve(simulatedAnswer(published, question));
  if (live) {
    answer = (question: string) => live.api.askAi({ embedKey: live.embedKey, question });
  }
  return {
    listCollections: () => Promise.resolve(groupIntoCollections(categories, published)),
    suggestArticles: (question) => Promise.resolve(summariesOf(matchArticles(published, question))),
    getArticle: (articleId) => findArticle(published, articleId),
    answer,
    startChat: (form) => startChat(options, form),
    sendMessage: () => Promise.resolve(),
    turnstileFrameUrl: live?.turnstileFrameUrl ?? null,
    supportEmail: null,
    history: live,
  };
}
