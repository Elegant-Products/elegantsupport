import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import type { KbArticle } from "../../shared/types";
import { stripMarkdown } from "../../shared/markdown";
import { matchArticles } from "./article-matching";
import { WidgetChatError, widgetAnswerApi } from "./widget-chat-client";

/**
 * The AI teammate's answer for the widget's answer step. In the settings preview and
 * the demo on mock data it is simulated from the best-matching article
 * (simulateAnswer); the demo against the Worker asks the real endpoint (useLiveAnswer).
 */

export interface AnswerSource {
  id: string;
  title: string;
  /** The article on the help centre; null in the preview, where nothing opens. */
  url: string | null;
}

/** `answer` is null when the AI teammate doesn't know. */
export type AnswerState = { status: "loading" } | { status: "failed"; message: string } | { status: "done"; answer: string | null; sources: AnswerSource[] };

/** The first two sentences of an article, without Markdown symbols. */
function summarise(body: string): string {
  const plain = stripMarkdown(body).replace(/\s+/g, " ").trim();
  const sentences = plain.match(/[^.!?]+[.!?]/g) ?? [plain];
  return sentences.slice(0, 2).join(" ").trim();
}

export function simulateAnswer(articles: KbArticle[], question: string): AnswerState {
  const matches = matchArticles(articles, question).slice(0, 2);
  const first = matches[0];
  if (!first) {
    return { status: "done", answer: null, sources: [] };
  }
  const sources: AnswerSource[] = [];
  for (const article of matches) {
    sources.push({ id: article.id, title: article.title, url: null });
  }
  return { status: "done", answer: summarise(first.body), sources };
}

export function useLiveAnswer(embedKey: string, question: string): AnswerState {
  const { t } = useTranslation("widget");
  const [state, setState] = useState<AnswerState>({ status: "loading" });

  useEffect(() => {
    let current = true;
    setState({ status: "loading" });
    widgetAnswerApi.ask({ embedKey, question }).then(
      (result) => {
        if (current) {
          setState({ status: "done", answer: result.answer, sources: result.sources });
        }
      },
      (failure: unknown) => {
        if (!current) {
          return;
        }
        const serverMessage = failure instanceof WidgetChatError ? failure.serverMessage : null;
        setState({ status: "failed", message: serverMessage ?? t("answer.failed") });
      },
    );
    return () => {
      current = false;
    };
  }, [embedKey, question, t]);

  return state;
}
