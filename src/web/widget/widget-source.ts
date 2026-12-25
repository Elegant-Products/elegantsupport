import type { Id, WidgetArticle, WidgetArticleSummary, WidgetCollection, WidgetContactMessage } from "../../shared/types";
import type { ChatOpening } from "./chat-conversation";
import type { WidgetApi } from "./widget-api";

/**
 * Where the widget's steps get their articles and answers, and where the form
 * goes. The dashboard's preview works on the knowledge base it
 * already has (preview-source.ts); widget.js on a customer's website calls the
 * Worker (embed/remote-source.ts). The steps never know which one they have.
 */

/** An article the AI teammate's answer is based on. */
export interface AnswerSource {
  id: Id;
  title: string;
  /** The article on the help centre; null in the dashboard's preview, where nothing opens. */
  url: string | null;
}

/** The AI teammate's answer to a question, with the articles it used. `answer` is null when it doesn't know. */
export interface WidgetAnswer {
  answer: string | null;
  sources: AnswerSource[];
}

/** The form as the widget sends it; the source adds the embed key and the visitor's token. */
export type WidgetContactForm = Omit<WidgetContactMessage, "embedKey" | "visitorToken">;

/** The Worker's public widget API for one widget. */
export interface LiveWidget {
  api: WidgetApi;
  embedKey: string;
  /** The spam check's frame (Cloudflare Turnstile) the form and a sign-in code need; null while the widget's spam protection is off. */
  turnstileFrameUrl: string | null;
}

export interface WidgetSource {
  /** The help centre's collections with their articles, in its order. */
  listCollections: () => Promise<WidgetCollection[]>;
  /** Up to 4 articles for the question; the most read ones while it's empty. */
  suggestArticles: (question: string) => Promise<WidgetArticleSummary[]>;
  getArticle: (articleId: Id) => Promise<WidgetArticle>;
  /** The AI teammate's answer, when the settings' aiAnswers is on; otherwise asking opens the form. */
  answer: (question: string) => Promise<WidgetAnswer>;
  /** Sends the form as a chat, while live chat is on. */
  startChat: (form: WidgetContactForm) => Promise<ChatOpening>;
  /** Sends the form as a message answered by email, while live chat is off. */
  sendMessage: (form: WidgetContactForm) => Promise<void>;
  /** The spam check's frame (Cloudflare Turnstile) the form needs; null while spam protection is off, and in the preview, which sends nothing. */
  turnstileFrameUrl: string | null;
  /** Offered when the form won't send; null in the preview, and while the workspace has no mailbox. */
  supportEmail: string | null;
  /** The visitor's open chat and earlier conversations, through the Worker; null in the settings preview, which has no visitor. */
  history: LiveWidget | null;
}
