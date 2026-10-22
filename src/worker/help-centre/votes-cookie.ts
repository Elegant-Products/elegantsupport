import type { Context } from "hono";
import { getCookie, setCookie } from "hono/cookie";
import type { Id } from "../../shared/types";

/**
 * One "Was this helpful?" answer per reader per article, with no personal data.
 *
 * The reader's browser keeps the articles it has answered, and how, in one
 * cookie: "ka_1:y.ka_2:n". The server stores nothing about the reader, only
 * the article's two counts. A browser that has answered isn't counted again,
 * and the page shows its earlier answer. The cookie is httpOnly, so page
 * scripts can't change it, and holds no identifier, so it tracks nobody and
 * needs no consent banner. Clearing cookies allows another vote: that's the
 * price of keeping nothing about readers on the server.
 */

export type HelpfulAnswer = "yes" | "no";

const COOKIE_NAME = "es_helpful";
const ONE_YEAR_SECONDS = 365 * 24 * 60 * 60;
/** Keeps the cookie well under browsers' 4 KB limit; the oldest answers go first. */
const MAX_ANSWERS = 80;

const answerCodes: Record<HelpfulAnswer, string> = { yes: "y", no: "n" };

function readAnswers(context: Context): Map<Id, HelpfulAnswer> {
  const answers = new Map<Id, HelpfulAnswer>();
  const value = getCookie(context, COOKIE_NAME, "host") ?? "";
  for (const entry of value.split(".")) {
    const [articleId, code] = entry.split(":");
    if (articleId && code === answerCodes.yes) {
      answers.set(articleId, "yes");
    }
    if (articleId && code === answerCodes.no) {
      answers.set(articleId, "no");
    }
  }
  return answers;
}

/** How this browser answered for the article, or null when it hasn't. */
export function readHelpfulAnswer(context: Context, articleId: Id): HelpfulAnswer | null {
  return readAnswers(context).get(articleId) ?? null;
}

/** Remembers the answer in this browser. Returns false when it had already answered, so the vote isn't counted twice. */
export function rememberHelpfulAnswer(context: Context, articleId: Id, answer: HelpfulAnswer): boolean {
  const answers = readAnswers(context);
  if (answers.has(articleId)) {
    return false;
  }
  answers.set(articleId, answer);
  const entries: string[] = [];
  for (const [id, given] of answers) {
    entries.push(`${id}:${answerCodes[given]}`);
  }
  const kept = entries.slice(-MAX_ANSWERS);
  setCookie(context, COOKIE_NAME, kept.join("."), {
    prefix: "host",
    path: "/",
    httpOnly: true,
    secure: true,
    sameSite: "Lax",
    maxAge: ONE_YEAR_SECONDS,
  });
  return true;
}
