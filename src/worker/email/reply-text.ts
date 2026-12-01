/**
 * The part of a customer's email worth showing in the thread. Mail programs quote
 * the whole conversation under every reply and add a signature; the thread already
 * has the conversation, so both are cut where the cut is reliable. The email as it
 * arrived is kept in R2 (email_messages.original_storage_key).
 */

/** Lines that start the quoted conversation in the common mail programs. */
const QUOTE_HEADERS = [
  // Gmail, Apple Mail, Thunderbird: "On Tue, 3 Mar 2026 at 10:02, Sara <sara@acme.com> wrote:"
  /^On\b.*\bwrote:\s*$/,
  // Zoho Mail: "---- On Tue, 01 Dec 2026 20:51:01 +0500 Asad <hello@acme.com> wrote ----"
  /^-{2,}\s*On\b.*\bwrote\s*-{2,}$/,
  // Outlook
  /^-{2,}\s*Original Message\s*-{2,}\s*$/i,
  /^_{10,}\s*$/,
  /^From:\s.+$/,
];

/** RFC 3676's signature line, "-- ", and the "Sent from my iPhone" family. */
const SIGNATURE_STARTS = [/^-- ?$/, /^Sent from my \w+/i, /^Get Outlook for /i];

function startsQuote(lines: string[], index: number): boolean {
  const line = lines[index].trim();
  for (const pattern of QUOTE_HEADERS) {
    if (pattern.test(line)) {
      return true;
    }
  }
  // Gmail wraps a long "On … wrote:" over two lines.
  const next = lines[index + 1]?.trim() ?? "";
  return /^On\b/.test(line) && /wrote:\s*$/.test(next);
}

function startsSignature(line: string): boolean {
  for (const pattern of SIGNATURE_STARTS) {
    if (pattern.test(line)) {
      return true;
    }
  }
  return false;
}

/** The lines before the quoted conversation or the signature, whichever comes first. */
function linesBeforeCut(lines: string[]): string[] {
  const kept: string[] = [];
  for (let index = 0; index < lines.length; index += 1) {
    if (startsQuote(lines, index) || startsSignature(lines[index])) {
      break;
    }
    kept.push(lines[index]);
  }
  return kept;
}

/** Quoted lines (">") at the end are the old conversation too. */
function withoutTrailingQuotes(lines: string[]): string[] {
  let end = lines.length;
  while (end > 0 && (lines[end - 1].startsWith(">") || lines[end - 1].trim() === "")) {
    end -= 1;
  }
  return lines.slice(0, end);
}

/** The customer's own words. When cutting would leave nothing, the whole text stays. */
export function withoutQuotedHistory(text: string): string {
  const lines = text.replaceAll("\r\n", "\n").split("\n");
  const kept = withoutTrailingQuotes(linesBeforeCut(lines)).join("\n").trim();
  if (kept === "") {
    return text.trim();
  }
  return kept;
}

const ENTITIES: Record<string, string> = { "&nbsp;": " ", "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#39;": "'" };

/** An HTML-only email as plain text: line breaks kept, tags and the quoted conversation's markup dropped. */
export function htmlToText(html: string): string {
  const text = html
    .replace(/<(style|script|head)[\s\S]*?<\/\1>/gi, "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|tr|h[1-6]|blockquote)>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&(nbsp|amp|lt|gt|quot|#39);/g, (entity) => ENTITIES[entity]);
  return text.replace(/\n{3,}/g, "\n\n").trim();
}
