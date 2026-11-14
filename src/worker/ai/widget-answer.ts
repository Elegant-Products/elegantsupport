import type { WidgetAiAnswer, WidgetAiQuestion, WidgetAiSource } from "../../shared/types";
import type { Db } from "../db/client";
import { readAiSettings } from "../domain/ai-settings";
import { checkOrigin, findWidgetByEmbedKey } from "../domain/widget-access";
import { RequestError } from "../lib/errors";
import { AiError } from "./errors";
import { findRelevantArticles, loadHelpCentreArticles, type KnowledgeArticle } from "./knowledge";
import { answerInstructions, answerPrompt, confidentAnswer, parseModelAnswer } from "./prompts";
import { findWorkspaceName, runAiTask } from "./teammate";

/**
 * The widget's "Get an answer" step: the AI teammate answers a customer's question from
 * the help centre's articles and names the ones it used, or says it doesn't know, and the
 * widget offers the contact form. It never makes an answer up: no matching article means
 * no call to the model at all, and an answer short of the confidence rule
 * (prompts.ts → confidentAnswer) is "I don't know".
 */

/**
 * An answer is a few sentences in a small JSON object. Reasoning models count their
 * thinking against this too, so it leaves them room without paying for an essay.
 */
const MAX_OUTPUT_TOKENS = 2_000;
/** A customer is waiting in the widget. */
const TIMEOUT_MS = 30_000;
export const MAX_QUESTION_LENGTH = 2_000;

const DONT_KNOW: WidgetAiAnswer = { answer: null, sources: [] };

function toSources(articles: KnowledgeArticle[]): WidgetAiSource[] {
  const sources: WidgetAiSource[] = [];
  for (const article of articles) {
    sources.push({ id: article.id, title: article.title, url: article.url });
  }
  return sources;
}

export async function answerWidgetQuestion(
  env: Env,
  db: Db,
  input: WidgetAiQuestion,
  origin: string | undefined,
  appOrigin: string,
  now: Date,
): Promise<WidgetAiAnswer> {
  const { workspaceId, settings: widget } = await findWidgetByEmbedKey(db, input.embedKey, now);
  checkOrigin(origin, appOrigin, widget);
  const ai = await readAiSettings(db, workspaceId);
  if (!widget.enabled || !widget.aiAnswers || !ai.enabled) {
    throw new RequestError(409, "AI answers are turned off. Send the team a message instead.");
  }
  const question = input.question.trim();
  if (question === "") {
    throw new RequestError(422, "Type your question first.");
  }
  if (!ai.useKnowledgeBase) {
    return DONT_KNOW;
  }
  const articles = findRelevantArticles(await loadHelpCentreArticles(env, db, workspaceId), question);
  if (articles.length === 0) {
    return DONT_KNOW;
  }

  const name = await findWorkspaceName(db, workspaceId);
  const task = {
    feature: "widget_answer" as const,
    instructions: answerInstructions(name),
    prompt: answerPrompt(question, articles),
    maxOutputTokens: MAX_OUTPUT_TOKENS,
    timeoutMs: TIMEOUT_MS,
  };
  let text: string;
  try {
    text = await runAiTask(env, db, workspaceId, ai, task, now);
  } catch (error) {
    // The customer can still write to the team; the workspace's problem (a key, the provider) isn't theirs.
    if (error instanceof AiError) {
      console.error("The widget's AI answer failed", { workspaceId, failure: error.failure });
      return DONT_KNOW;
    }
    throw error;
  }
  const answer = confidentAnswer(parseModelAnswer(text), articles);
  if (answer === null) {
    return DONT_KNOW;
  }
  return { answer: answer.text, sources: toSources(answer.articles) };
}
