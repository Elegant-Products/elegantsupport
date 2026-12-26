/** Whether a link in text someone wrote goes to a web page or an email address, so not to a script (javascript:…). */
export function isWebOrEmailLink(href: string): boolean {
  return /^(https?:|mailto:)/i.test(href);
}

/** A run of plain text, or a link with where it goes. */
export interface TextPiece {
  text: string;
  href: string | null;
}

const WEB_ADDRESS = /(?:https?:\/\/|\bwww\.)(?:(?!\]\()[^\s<>"`])+/;
const EMAIL_ADDRESS = /[a-z0-9._%+-]{1,64}@(?:[a-z0-9-]{1,63}\.)+[a-z]{2,63}/;
const ADDRESS = new RegExp(`${WEB_ADDRESS.source}|${EMAIL_ADDRESS.source}`, "gi");

/**
 * Splits plain text into its web and email addresses and the text between
 * them. A link always reads as the address it opens, so nobody is sent
 * somewhere the text doesn't name.
 */
export function splitLinks(text: string): TextPiece[] {
  const pieces: TextPiece[] = [];
  let end = 0;
  for (const match of text.matchAll(ADDRESS)) {
    const address = withoutSentenceEnd(match[0]);
    const href = hrefOf(address);
    if (!URL.canParse(href)) {
      continue;
    }
    if (match.index > end) {
      pieces.push({ text: text.slice(end, match.index), href: null });
    }
    pieces.push({ text: address, href });
    end = match.index + address.length;
  }
  if (end < text.length) {
    pieces.push({ text: text.slice(end), href: null });
  }
  return pieces;
}

/** [label](address), with an address that may hold brackets of its own and a title after it. A "!" in front makes it an image. */
const MARKDOWN_LINK = /!?\[([^[\]\n]+)\]\(((?:https?:\/\/|mailto:)(?:[^\s()]|\([^\s()]*\))+)(?:\s+"[^"\n]*")?\)/gi;

/**
 * The same for text our own side wrote, where [label](address) is a link that
 * reads as its label. Never for a customer's text: a label can hide where the
 * link goes.
 */
export function splitMarkdownLinks(text: string): TextPiece[] {
  const pieces: TextPiece[] = [];
  let end = 0;
  for (const match of text.matchAll(MARKDOWN_LINK)) {
    const [link, label, href] = match;
    const isImage = link.startsWith("!");
    if (isImage || !URL.canParse(href)) {
      continue;
    }
    pieces.push(...splitLinks(text.slice(end, match.index)), { text: label, href });
    end = match.index + link.length;
  }
  pieces.push(...splitLinks(text.slice(end)));
  return pieces;
}

function hrefOf(address: string): string {
  if (/^https?:\/\//i.test(address)) {
    return address;
  }
  if (/^www\./i.test(address)) {
    return `https://${address}`;
  }
  return `mailto:${address}`;
}

/** The address without the punctuation of the sentence around it. A closing bracket stays when the address opened it. */
function withoutSentenceEnd(address: string): string {
  let kept = address;
  while (/[.,;:!?'*]$/.test(kept) || endsWithUnopenedBracket(kept)) {
    kept = kept.slice(0, -1);
  }
  return kept;
}

function endsWithUnopenedBracket(address: string): boolean {
  if (address.endsWith(")")) {
    return address.split(")").length > address.split("(").length;
  }
  if (address.endsWith("]")) {
    return address.split("]").length > address.split("[").length;
  }
  return false;
}
