import { isWebOrEmailLink } from "../../shared/links";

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
  // German: "Am 01.12.2026 um 20:51 schrieb Sara <sara@acme.com>:"
  /^Am\b.*\bschrieb\b.*:\s*$/,
  // French: "Le mar. 1 déc. 2026 à 20:51, Sara <sara@acme.com> a écrit :"
  /^Le\b.*\ba écrit\s*:\s*$/,
  // Spanish: "El mar, 1 dic 2026 a las 20:51, Sara (<sara@acme.com>) escribió:"
  /^El\b.*\bescribió:\s*$/,
  // Outlook
  /^-{2,}\s*Original Message\s*-{2,}\s*$/i,
  /^_{10,}\s*$/,
];

/** RFC 3676's signature line, "-- ", and the "Sent from my iPhone" family. */
const SIGNATURE_STARTS = [/^-- ?$/, /^Sent from my \w+/i, /^Get Outlook for /i];

function isQuoteHeader(text: string): boolean {
  for (const pattern of QUOTE_HEADERS) {
    if (pattern.test(text)) {
      return true;
    }
  }
  return false;
}

/**
 * Outlook and forwarded mail copy the old email's headers: "From:", then "Sent:" or "Date:"
 * and "To:" on the lines right under it. "From:" alone is the customer's or a website
 * form's own text, as in "From: Sara <sara@acme.com>" above the message.
 */
function startsCopiedHeaders(lines: string[], index: number): boolean {
  if (!/^From:\s.+$/.test(lines[index].trim())) {
    return false;
  }
  for (const line of lines.slice(index + 1)) {
    if (line.trim() === "") {
      return false;
    }
    if (/^(Sent|Date|To):\s/.test(line.trim())) {
      return true;
    }
  }
  return false;
}

function startsQuote(lines: string[], index: number): boolean {
  const line = lines[index].trim();
  if (isQuoteHeader(line) || startsCopiedHeaders(lines, index)) {
    return true;
  }
  // Gmail wraps a long header ("On … wrote:", "Am … schrieb …:") over two lines.
  const next = lines[index + 1]?.trim() ?? "";
  return next !== "" && isQuoteHeader(`${line} ${next}`);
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

/** Each line without the spaces around it, and never more than one blank line in a row: HTML's indentation isn't part of the text. */
function withoutIndentation(text: string): string {
  const lines = text.split("\n").map((line) => line.trim());
  return lines
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function decodeEntities(text: string): string {
  return text.replace(/&(nbsp|amp|lt|gt|quot|#39);/g, (entity) => ENTITIES[entity]);
}

/** Tags dropped, with a line break where a block ended. Entities stay as they are. */
function withoutTags(html: string): string {
  return html
    .replace(/<br\s*\/?>\s*/gi, "\n")
    .replace(/<\/(p|div|li|tr|h[1-6]|blockquote)>/gi, "\n")
    .replace(/<[^>]+>/g, "");
}

const LINK = /<a\b([^>]*)>([\s\S]*?)<\/a>/gi;
const HREF = /(?:^|\s)href\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/i;

/** The web or email address a link opens, or null for any other link (a script, a phone number, a place in the page). */
function addressOfLink(attributes: string): string | null {
  const match = HREF.exec(attributes);
  const href = decodeEntities(match?.[1] ?? match?.[2] ?? match?.[3] ?? "").trim();
  if (!isWebOrEmailLink(href) || !URL.canParse(href)) {
    return null;
  }
  const url = new URL(href);
  if (url.protocol === "mailto:") {
    return url.pathname;
  }
  return url.href;
}

/** Whether a link's words are already its address, as in <a href="https://acme.com/">www.acme.com</a>. */
function readsAsAddress(words: string, address: string): boolean {
  const bare = (text: string) =>
    text
      .toLowerCase()
      .replace(/^https?:\/\//, "")
      .replace(/^www\./, "")
      .replace(/\/$/, "");
  return bare(words) === bare(address);
}

/**
 * Links as "Open report (https://acme.com/report)". The thread makes the address clickable,
 * and the agent sees where it goes before opening it. A link around only a picture has no
 * words to show, so it is dropped with the picture.
 */
function withLinkAddresses(html: string): string {
  return html.replace(LINK, (_link, attributes: string, content: string) => {
    const text = withoutTags(content);
    const words = text.trimEnd();
    const lineBreaks = text.slice(words.length);
    const address = addressOfLink(attributes);
    if (address === null || decodeEntities(words).trim() === "") {
      return text;
    }
    // The whole email's entities are decoded last, so the address must survive that.
    const escapedAddress = address.replaceAll("&", "&amp;");
    if (readsAsAddress(decodeEntities(words).trim(), address)) {
      return escapedAddress + lineBreaks;
    }
    return `${words} (${escapedAddress})${lineBreaks}`;
  });
}

/** An HTML-only email as plain text: line breaks and links' addresses kept, tags and the quoted conversation's markup dropped. */
export function htmlToText(html: string): string {
  const visible = html.replace(/<(style|script|head)[\s\S]*?<\/\1>/gi, "");
  return withoutIndentation(decodeEntities(withoutTags(withLinkAddresses(visible))));
}
