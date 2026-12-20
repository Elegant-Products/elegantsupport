import { escapeHtml } from "../lib/html";

/**
 * The sign-in code a website widget visitor asks for to see their conversations
 * (domain/widget-visitors.ts). English for now, like every server message.
 */

export interface VisitorCodeEmailInput {
  workspaceName: string;
  code: string;
  minutes: number;
}

export interface VisitorCodeEmail {
  subject: string;
  text: string;
  html: string;
}

export function visitorCodeEmail(input: VisitorCodeEmailInput): VisitorCodeEmail {
  const intro = `Here is your code to see your conversations with ${input.workspaceName}:`;
  const expiry = `Type it in the chat window. It works for ${input.minutes} minutes.`;
  const ignore = "If you didn't ask for it, you can ignore this email.";

  const text = [intro, input.code, expiry, ignore].join("\n\n");
  const html = `<div style="font-family:system-ui,sans-serif;font-size:14px;line-height:1.6;color:#18181b">
<p>${escapeHtml(intro)}</p>
<p style="font-size:28px;font-weight:700;letter-spacing:6px">${escapeHtml(input.code)}</p>
<p>${escapeHtml(expiry)}</p>
<p style="color:#71717a">${escapeHtml(ignore)}</p>
</div>`;
  return { subject: `${input.code} is your code for ${input.workspaceName}`, text, html };
}
