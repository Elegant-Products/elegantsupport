import PostalMime, { type Address, type Attachment as MimePart, type Email } from "postal-mime";
import { openDb } from "../db/client";
import { acceptInboundEmail, findMailbox, type InboundEmail } from "../domain/inbound-email";
import type { IncomingFile } from "../domain/files";
import { splitPlusAddress } from "./addresses";
import { htmlToText, withoutQuotedHistory } from "./reply-text";

/**
 * Inbound email from Cloudflare Email Routing: a rule sends the inbound domain's mail
 * (and, if you like, the support addresses' own) to this Worker's email handler.
 * postal-mime parses it here; domain/inbound-email.ts does the rest. Mail for an
 * address no mailbox has is refused, so the sender gets a bounce rather than silence.
 */

/** Precedence values that mean nobody wrote this by hand. Mailing lists ("list") still get in. */
const AUTOMATIC_PRECEDENCE = new Set(["bulk", "junk", "auto_reply"]);

function header(email: Email, name: string): string | null {
  const found = email.headers.find((candidate) => candidate.key === name);
  return found?.value.trim() ?? null;
}

/** Headers that only auto-replies carry (Exchange, Outlook and others), whatever their value. */
const AUTO_REPLY_HEADERS = ["x-autoreply", "x-autorespond", "x-auto-response-suppress"];

/** No-reply and bounce addresses: an answer would go nowhere, or start a loop. */
const UNREAD_SENDER = /^(no-?reply|do-?not-?reply|mailer-daemon|postmaster|bounces?)([+._-]|$)/;

function isUnreadAddress(address: string): boolean {
  const localPart = address.split("@")[0].toLowerCase();
  return UNREAD_SENDER.test(localPart);
}

/**
 * An auto-reply, bounce or bulk mail, or mail from an address nobody reads: RFC 3834's
 * Auto-Submitted, Precedence, the auto-reply headers, an empty envelope sender, or a
 * no-reply or mailer-daemon sender. Answering one could start a loop, so it never
 * becomes a ticket.
 */
export function isAutomaticEmail(email: Email, envelopeFrom: string, senderAddress: string): boolean {
  if (envelopeFrom === "" || envelopeFrom === "<>") {
    return true;
  }
  if (isUnreadAddress(senderAddress)) {
    return true;
  }
  const autoSubmitted = header(email, "auto-submitted");
  if (autoSubmitted !== null && autoSubmitted.toLowerCase() !== "no") {
    return true;
  }
  for (const name of AUTO_REPLY_HEADERS) {
    if (header(email, name) !== null) {
      return true;
    }
  }
  const precedence = header(email, "precedence");
  return precedence !== null && AUTOMATIC_PRECEDENCE.has(precedence.toLowerCase());
}

function sender(address: Address | undefined, envelopeFrom: string): { address: string; name: string } {
  let mailbox = address;
  if (mailbox?.group) {
    mailbox = mailbox.group[0];
  }
  if (!mailbox?.address) {
    return { address: envelopeFrom.toLowerCase(), name: "" };
  }
  return { address: mailbox.address.toLowerCase(), name: mailbox.name };
}

function withoutBrackets(id: string): string {
  return id.trim().replace(/^</, "").replace(/>$/, "");
}

/** Every <id> in References, then In-Reply-To, so the newest comes last. */
function referencedIds(email: Email): string[] {
  const ids: string[] = [];
  const text = `${email.references ?? ""} ${email.inReplyTo ?? ""}`;
  for (const match of text.matchAll(/<([^<>\s]+)>/g)) {
    ids.push(match[1]);
  }
  return ids;
}

function bytesOf(content: MimePart["content"]): Uint8Array {
  if (typeof content === "string") {
    return new TextEncoder().encode(content);
  }
  if (content instanceof Uint8Array) {
    return content;
  }
  return new Uint8Array(content);
}

function filesOf(email: Email): IncomingFile[] {
  const files: IncomingFile[] = [];
  for (const part of email.attachments) {
    files.push({ fileName: part.filename ?? "attachment", contentType: part.mimeType, bytes: bytesOf(part.content) });
  }
  return files;
}

function bodyOf(email: Email): string {
  let text = email.text ?? "";
  if (text.trim() === "" && email.html) {
    text = htmlToText(email.html);
  }
  return withoutQuotedHistory(text);
}

export async function parseInboundEmail(original: Uint8Array, envelopeFrom: string): Promise<InboundEmail> {
  const email = await PostalMime.parse(original);
  const from = sender(email.from, envelopeFrom);
  let headerMessageId: string | null = null;
  if (email.messageId) {
    headerMessageId = withoutBrackets(email.messageId);
  }
  return {
    fromAddress: from.address,
    fromName: from.name,
    subject: email.subject ?? "",
    headerMessageId,
    referencedIds: referencedIds(email),
    body: bodyOf(email),
    automatic: isAutomaticEmail(email, envelopeFrom, from.address),
    files: filesOf(email),
    original,
  };
}

export async function receiveEmail(message: ForwardableEmailMessage, env: Env): Promise<void> {
  const db = openDb(env.DB);
  const { address: recipient, tag } = splitPlusAddress(message.to);
  const mailbox = await findMailbox(db, recipient);
  if (!mailbox) {
    message.setReject("There's no mailbox at this address.");
    return;
  }
  const original = new Uint8Array(await new Response(message.raw).arrayBuffer());
  const email = await parseInboundEmail(original, message.from);
  await acceptInboundEmail(env, db, email, tag, mailbox, new Date());
}
