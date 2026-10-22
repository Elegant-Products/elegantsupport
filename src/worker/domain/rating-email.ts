import { SATISFACTION_SCORES } from "../../shared/satisfaction";
import type { SatisfactionScore } from "../../shared/types";
import { escapeHtml } from "../lib/html";

/**
 * The rating email, worded like the preview in Settings → Satisfaction ratings
 * (satisfaction.json → email). English for now, like every server message.
 */

const SCORE_LABELS: Record<SatisfactionScore, string> = { good: "Good", okay: "Okay", bad: "Bad" };

export interface RatingEmailInput {
  appUrl: string;
  token: string;
  workspaceName: string;
  customerName: string;
  ticketNumber: number;
  ticketSubject: string;
  question: string;
  askForComment: boolean;
}

export interface RatingEmail {
  subject: string;
  text: string;
  html: string;
}

/** The page a rating link opens. Exported for the tests. */
export function ratingLink(appUrl: string, token: string, score: SatisfactionScore): string {
  return `${appUrl}/api/rate/${token}?score=${score}`;
}

function firstName(fullName: string): string {
  return fullName.split(" ")[0];
}

function closingLine(askForComment: boolean): string {
  if (askForComment) {
    return "One click is all it takes, and you can add a comment after.";
  }
  return "One click is all it takes.";
}

function htmlButton(href: string, label: string): string {
  return `<a href="${escapeHtml(href)}" style="display:inline-block;margin:0 8px 8px 0;padding:10px 18px;border:1px solid #d4d4d8;border-radius:8px;color:#18181b;text-decoration:none;font-weight:600">${escapeHtml(label)}</a>`;
}

export function ratingEmail(input: RatingEmailInput): RatingEmail {
  const greeting = `Hi ${firstName(input.customerName)},`;
  const intro = `Your conversation “${input.ticketSubject}” is closed. We'd love to know how it went.`;
  const closing = closingLine(input.askForComment);
  const footer = `Sent by ${input.workspaceName} about ticket #${input.ticketNumber}.`;

  const textChoices: string[] = [];
  const htmlChoices: string[] = [];
  for (const score of SATISFACTION_SCORES) {
    const link = ratingLink(input.appUrl, input.token, score);
    textChoices.push(`${SCORE_LABELS[score]}: ${link}`);
    htmlChoices.push(htmlButton(link, SCORE_LABELS[score]));
  }

  const text = [greeting, intro, input.question, textChoices.join("\n"), closing, footer].join("\n\n");
  const html = `<div style="font-family:system-ui,sans-serif;font-size:14px;line-height:1.6;color:#18181b">
<p>${escapeHtml(greeting)}</p>
<p>${escapeHtml(intro)}</p>
<p style="font-weight:600">${escapeHtml(input.question)}</p>
<p>${htmlChoices.join("")}</p>
<p style="color:#71717a">${escapeHtml(closing)}</p>
<p style="border-top:1px solid #e4e4e7;padding-top:12px;font-size:12px;color:#71717a">${escapeHtml(footer)}</p>
</div>`;
  return { subject: `How did we do? [#${input.ticketNumber}]`, text, html };
}
