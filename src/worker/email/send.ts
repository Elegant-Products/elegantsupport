import { desc, lte } from "drizzle-orm";
import type { Id, OutboxEmail } from "../../shared/types";
import type { Db } from "../db/client";
import { outbox } from "../db/schema";
import { newId } from "../lib/ids";
import { isoTime, minutesFrom } from "../lib/time";
import { postmarkSend, type PostmarkAttachment } from "./postmark";

/**
 * Every email the Worker sends goes through sendEmail. With a Postmark server token
 * (secret POSTMARK_SERVER_TOKEN) it goes out through Postmark's HTTP API. Without one
 * it is kept in the outbox table instead, so local development and tests never send
 * real mail; the dashboard's /dev/outbox page shows it. The hourly sweep deletes what
 * has been there a day, since it holds working links (deleteOldOutboxEmail).
 */

export interface EmailFile {
  fileName: string;
  contentType: string;
  bytes: Uint8Array;
}

export interface OutgoingEmail {
  /** Null for account email, which belongs to no workspace. */
  workspaceId: Id | null;
  from: string;
  to: string;
  replyTo: string | null;
  subject: string;
  text: string;
  html: string | null;
  /** Extra headers, like Message-ID, In-Reply-To and References. */
  headers: Record<string, string>;
  attachments: EmailFile[];
}

/** Postmark's id for the email, or null when it went to the outbox. */
export interface SentEmail {
  providerMessageId: string | null;
}

function toBase64(bytes: Uint8Array): string {
  const CHUNK = 0x8000;
  let binary = "";
  for (let start = 0; start < bytes.length; start += CHUNK) {
    binary += String.fromCharCode(...bytes.subarray(start, start + CHUNK));
  }
  return btoa(binary);
}

function postmarkHeaders(headers: Record<string, string>): { Name: string; Value: string }[] {
  const list: { Name: string; Value: string }[] = [];
  for (const [name, value] of Object.entries(headers)) {
    list.push({ Name: name, Value: value });
  }
  return list;
}

function postmarkAttachments(files: EmailFile[]): PostmarkAttachment[] {
  const list: PostmarkAttachment[] = [];
  for (const file of files) {
    list.push({ Name: file.fileName, Content: toBase64(file.bytes), ContentType: file.contentType });
  }
  return list;
}

async function sendWithPostmark(serverToken: string, email: OutgoingEmail): Promise<SentEmail> {
  const providerMessageId = await postmarkSend(serverToken, {
    From: email.from,
    To: email.to,
    ReplyTo: email.replyTo ?? undefined,
    Subject: email.subject,
    TextBody: email.text,
    HtmlBody: email.html ?? undefined,
    Headers: postmarkHeaders(email.headers),
    Attachments: postmarkAttachments(email.attachments),
    MessageStream: "outbound",
  });
  return { providerMessageId };
}

async function keepInOutbox(db: Db, email: OutgoingEmail, now: Date): Promise<SentEmail> {
  const files: OutboxEmail["attachments"] = [];
  for (const file of email.attachments) {
    files.push({ fileName: file.fileName, contentType: file.contentType, sizeBytes: file.bytes.byteLength });
  }
  await db.insert(outbox).values({
    id: newId("out"),
    workspaceId: email.workspaceId,
    fromAddress: email.from,
    toAddress: email.to,
    replyTo: email.replyTo,
    subject: email.subject,
    textBody: email.text,
    htmlBody: email.html,
    headers: email.headers,
    attachments: files,
    createdAt: isoTime(now),
  });
  return { providerMessageId: null };
}

/**
 * Sends the email, or keeps it in the outbox when no Postmark token is set. Throws
 * PermanentSendError when Postmark refuses the email itself, and any other error when
 * it is worth trying again.
 */
export async function sendEmail(env: Env, db: Db, email: OutgoingEmail, now: Date): Promise<SentEmail> {
  const serverToken = env.POSTMARK_SERVER_TOKEN;
  if (!serverToken) {
    return keepInOutbox(db, email, now);
  }
  return sendWithPostmark(serverToken, email);
}

const OUTBOX_PAGE = 100;
/** How long the outbox keeps an email. */
const OUTBOX_KEEP_MINUTES = 24 * 60;

function toOutboxEmail(row: typeof outbox.$inferSelect): OutboxEmail {
  return {
    id: row.id,
    from: row.fromAddress,
    to: row.toAddress,
    replyTo: row.replyTo,
    subject: row.subject,
    text: row.textBody,
    html: row.htmlBody,
    headers: row.headers,
    attachments: row.attachments,
    createdAt: row.createdAt,
  };
}

/** The newest kept email, newest first. Every workspace's, since it's a development tool. */
export async function listOutbox(db: Db): Promise<OutboxEmail[]> {
  const rows = await db.select().from(outbox).orderBy(desc(outbox.createdAt)).limit(OUTBOX_PAGE);
  const emails: OutboxEmail[] = [];
  for (const row of rows) {
    emails.push(toOutboxEmail(row));
  }
  return emails;
}

/** The hourly sweep: deletes outbox email older than a day, with the account links in it. */
export async function deleteOldOutboxEmail(db: Db, now: Date): Promise<void> {
  await db.delete(outbox).where(lte(outbox.createdAt, isoTime(minutesFrom(now, -OUTBOX_KEEP_MINUTES))));
}
