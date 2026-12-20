import type { Id, WidgetArticle, WidgetArticleSummary, WidgetContactMessage } from "../../shared/types";
import type { WidgetApi } from "./widget-api";

/**
 * Where the widget's steps get their articles and answers, and where the contact
 * form and the chat go. The dashboard's preview works on the knowledge base it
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

/** The contact form as the widget sends it; the source adds the embed key and the visitor's token. */
export type WidgetContactForm = Omit<WidgetContactMessage, "embedKey" | "visitorToken">;

/** The Worker's public widget API for one widget. */
export interface LiveWidget {
  api: WidgetApi;
  embedKey: string;
  /** The spam check's frame (Cloudflare Turnstile) a chat needs before it starts; null while the widget's spam protection is off. */
  turnstileFrameUrl: string | null;
}

/** Simulated replies (the settings preview, the demo on mock data), or the Worker's real chat API. */
export type WidgetChatMode = { kind: "simulated"; teammateName: string } | ({ kind: "live" } & LiveWidget);

export interface WidgetSource {
  /** Up to 4 articles for the question; the most read ones while it's empty. */
  suggestArticles: (question: string) => Promise<WidgetArticleSummary[]>;
  getArticle: (articleId: Id) => Promise<WidgetArticle>;
  /** The AI teammate's answer, when the settings' aiAnswers is on; otherwise asking opens the contact form. */
  answer: (question: string) => Promise<WidgetAnswer>;
  sendMessage: (form: WidgetContactForm) => Promise<void>;
  /** The spam check's frame (Cloudflare Turnstile) the contact form needs; null while spam protection is off, and in the preview, which sends nothing. */
  turnstileFrameUrl: string | null;
  /** Show the contact form's "Attach a file" button when the settings allow files. Only the preview does: the contact form takes no uploads yet (the chat and old conversations do). */
  canAttachFiles: boolean;
  chat: WidgetChatMode;
  /** A returning visitor's conversations, through the Worker; null in the settings preview, which has no visitor. */
  history: LiveWidget | null;
}
