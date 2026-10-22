import { Marked, type Tokens } from "marked";

/**
 * An agent's reply (Markdown, from the composer) as the email's HTML part. HTML
 * typed into the reply shows as text, and only web and mail links stay links. The
 * plain-text part is the Markdown itself, which reads well as it is.
 */

const SAFE_LINK = /^(https?:|mailto:)/i;

function escapeHtml(text: string): string {
  return text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
}

const markdown = new Marked({
  gfm: true,
  renderer: {
    html({ text }: Tokens.HTML | Tokens.Tag): string {
      return escapeHtml(text);
    },
    link({ href, tokens }: Tokens.Link): string {
      const label = this.parser.parseInline(tokens);
      if (!SAFE_LINK.test(href)) {
        return label;
      }
      return `<a href="${escapeHtml(href)}">${label}</a>`;
    },
    image({ href, text }: Tokens.Image): string {
      if (!/^https?:/i.test(href)) {
        return escapeHtml(text);
      }
      return `<img src="${escapeHtml(href)}" alt="${escapeHtml(text)}" style="max-width:100%;height:auto">`;
    },
  },
});

const PAGE_STYLE = "font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;font-size:15px;line-height:1.5;color:#1f2328";

/** The reply and its signature, below each other, as one HTML document. */
export function emailHtml(parts: string[]): string {
  const sections: string[] = [];
  for (const part of parts) {
    sections.push(`<div>${markdown.parse(part, { async: false })}</div>`);
  }
  return `<!doctype html><html><body style="${PAGE_STYLE}">${sections.join("")}</body></html>`;
}

/** The same, as plain text. */
export function emailText(parts: string[]): string {
  return parts.join("\n\n");
}
