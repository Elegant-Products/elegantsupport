import { SATISFACTION_SCORES } from "../../shared/satisfaction";
import type { SatisfactionScore } from "../../shared/types";
import { escapeHtml } from "../lib/html";

/**
 * The pages a rating email's links open: small, server-rendered, no sign-in. Each one
 * is a light card in the workspace's brand colour, like the widget.
 */

const SCORE_LABELS: Record<SatisfactionScore, string> = { good: "Good", okay: "Okay", bad: "Bad" };

export interface PageFrame {
  workspaceName: string;
  brandColor: string;
  /** For the one inline script, allowed by the page's Content-Security-Policy. */
  nonce: string;
}

function page(frame: PageFrame, title: string, body: string): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>${escapeHtml(title)} · ${escapeHtml(frame.workspaceName)}</title>
<style>
  body { margin: 0; background: #f4f4f5; color: #18181b; font: 15px/1.6 system-ui, -apple-system, "Segoe UI", sans-serif; }
  main { box-sizing: border-box; max-width: 440px; margin: 48px auto; padding: 0 16px; }
  .card { background: #fff; border: 1px solid #e4e4e7; border-radius: 12px; padding: 24px; }
  h1 { margin: 0 0 8px; font-size: 18px; }
  p { margin: 0 0 16px; color: #52525b; }
  .workspace { margin: 0 0 16px; font-size: 13px; font-weight: 600; color: ${frame.brandColor}; }
  .choices { display: flex; flex-wrap: wrap; gap: 8px; }
  button { font: inherit; font-weight: 600; cursor: pointer; border-radius: 8px; padding: 10px 18px; border: 1px solid #d4d4d8; background: #fff; color: #18181b; }
  button.primary { background: ${frame.brandColor}; border-color: ${frame.brandColor}; color: #fff; }
  textarea { box-sizing: border-box; width: 100%; min-height: 110px; margin: 0 0 12px; padding: 10px; font: inherit; border: 1px solid #d4d4d8; border-radius: 8px; }
  label { display: block; margin: 0 0 6px; font-weight: 600; }
</style>
</head>
<body><main><div class="card"><p class="workspace">${escapeHtml(frame.workspaceName)}</p>${body}</div></main></body>
</html>`;
}

/**
 * The page a link opens. The rating is only recorded by the form's POST: link checkers
 * in mail systems open every link in an email, and must not rate the conversation.
 * A person's browser runs the script, which sends the score they clicked straight away;
 * without scripts, they press the button.
 */
export function chooseScorePage(frame: PageFrame, question: string, chosen: SatisfactionScore | null): string {
  const buttons: string[] = [];
  for (const score of SATISFACTION_SCORES) {
    let className = "";
    if (score === chosen) {
      className = ' class="primary"';
    }
    buttons.push(`<button type="submit" name="score" value="${score}"${className}>${SCORE_LABELS[score]}</button>`);
  }
  let autoSubmit = "";
  if (chosen) {
    autoSubmit = `<script nonce="${frame.nonce}">document.querySelector('button[value="${chosen}"]').click();</script>`;
  }
  const body = `<h1>${escapeHtml(question)}</h1>
<form method="post"><div class="choices">${buttons.join("")}</div></form>${autoSubmit}`;
  return page(frame, question, body);
}

export function thanksPage(frame: PageFrame, token: string, score: SatisfactionScore, askForComment: boolean): string {
  let commentForm = "";
  if (askForComment) {
    commentForm = `<form method="post" action="/api/rate/${escapeHtml(token)}/comment">
<label for="comment">Anything you'd like to add? (optional)</label>
<textarea id="comment" name="comment" maxlength="1000"></textarea>
<button type="submit" class="primary">Send comment</button>
</form>`;
  }
  const body = `<h1>Thanks for your rating</h1>
<p>You rated the help you received ${SCORE_LABELS[score]}.</p>${commentForm}`;
  return page(frame, "Thanks for your rating", body);
}

export function commentThanksPage(frame: PageFrame): string {
  return page(frame, "Thanks", "<h1>Thanks for your comment</h1><p>The team will read it.</p>");
}

export function messagePage(frame: PageFrame, title: string, message: string): string {
  return page(frame, title, `<h1>${escapeHtml(title)}</h1><p>${escapeHtml(message)}</p>`);
}
