import type { Id, WidgetArticle, WidgetArticleSummary, WidgetContactMessage } from "../../shared/types";
import type { WidgetApi } from "./widget-api";

/**
 * Where the widget's steps get their articles and answers, and where the contact
 * form and the chat go. The dashboard's preview works on the knowledge base it
 * already has (preview-source.ts); widget.js on a customer's website calls the
 * Worker (embed/remote-source.ts). The steps never know which one they have.
 */

/** The AI teammate's answer to a question, with the articles it used. Null text: it found nothing to answer from. */
export interface WidgetAnswer {
  text: string | null;
  sources: WidgetArticleSummary[];
}

/** The contact form as the widget sends it; the source adds the embed key. */
export type WidgetContactForm = Omit<WidgetContactMessage, "embedKey">;

/** Simulated replies (the settings preview, the demo on mock data), or the Worker's real chat API. */
export type WidgetChatMode = { kind: "simulated"; teammateName: string } | { kind: "live"; api: WidgetApi; embedKey: string };

export interface WidgetSource {
  /** Up to 4 articles for the question; the most read ones while it's empty. */
  suggestArticles: (question: string) => Promise<WidgetArticleSummary[]>;
  getArticle: (articleId: Id) => Promise<WidgetArticle>;
  /** Null when nothing can answer questions: asking then opens the contact form instead. */
  answer: ((question: string) => Promise<WidgetAnswer>) | null;
  sendMessage: (form: WidgetContactForm) => Promise<void>;
  /** Show the "Attach a file" buttons when the settings allow files. Only the preview does: uploads from the widget aren't built yet. */
  canAttachFiles: boolean;
  chat: WidgetChatMode;
}
