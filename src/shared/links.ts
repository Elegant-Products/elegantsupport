/** Whether a link in text someone wrote goes to a web page or an email address, so not to a script (javascript:…). */
export function isWebOrEmailLink(href: string): boolean {
  return /^(https?:|mailto:)/i.test(href);
}

/** A run of plain text, or a web or email address with where it goes. */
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
