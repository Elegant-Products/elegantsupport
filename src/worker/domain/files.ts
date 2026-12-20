import { and, eq, inArray, isNull, lt } from "drizzle-orm";
import { attachmentProblem, MAX_ATTACHMENT_BYTES } from "../../shared/attachments";
import { isUploadableImageType } from "../../shared/images";
import type { Attachment, Id } from "../../shared/types";
import { chunkIds, runTogether, type Db, type Statement } from "../db/client";
import { attachments } from "../db/schema";
import type { SignedInMember } from "../env";
import { appOrigin } from "../lib/app-url";
import { newId } from "../lib/ids";
import { readImageFacts } from "../lib/image-size";
import { notFound, RequestError } from "../lib/errors";
import { attachmentStorageKey, imageStorageKey } from "../lib/storage-keys";
import { isoTime } from "../lib/time";
import { toAttachment } from "./ticket-records";

/**
 * Files in the FILES bucket (R2), under the keys in lib/storage-keys.ts: attachments
 * (signed-in members only), public images, and inbound email as it arrived. Size and
 * type rules come from shared/attachments.ts and shared/images.ts, the same ones the composer uses.
 */

/** A file on its way in: from an upload or an email. */
export interface IncomingFile {
  fileName: string;
  contentType: string;
  bytes: Uint8Array;
}

const LIMIT_IN_MB = MAX_ATTACHMENT_BYTES / (1024 * 1024);

// ---------- Attachments ----------

/** The composer's rules, checked again here: programs and files over the limit are refused, with the mock's words. */
export function checkAttachmentAllowed(file: IncomingFile): void {
  const problem = attachmentProblem({ name: file.fileName, size: file.bytes.byteLength, type: file.contentType });
  if (problem === "blocked") {
    throw new RequestError(415, `${file.fileName} is a program, and programs can't be attached.`);
  }
  if (problem === "tooLarge") {
    throw new RequestError(413, `${file.fileName} is over the ${LIMIT_IN_MB} MB limit.`);
  }
}

export type AttachmentRow = typeof attachments.$inferInsert;

/**
 * Puts the file in R2 and returns its attachments row, not yet inserted, so the
 * caller can land it with the message it belongs to. An image gets its size in pixels.
 */
export async function putAttachmentFile(env: Env, workspaceId: Id, file: IncomingFile, messageId: Id | null, now: Date): Promise<AttachmentRow> {
  const attachmentId = newId("att");
  const storageKey = attachmentStorageKey(workspaceId, attachmentId);
  const contentType = file.contentType || "application/octet-stream";
  await env.FILES.put(storageKey, file.bytes, { httpMetadata: { contentType } });
  const image = readImageFacts(file.bytes);
  return {
    id: attachmentId,
    workspaceId,
    messageId,
    fileName: file.fileName,
    sizeBytes: file.bytes.byteLength,
    contentType,
    width: image?.width ?? null,
    height: image?.height ?? null,
    storageKey,
    createdAt: isoTime(now),
  };
}

/** An agent's upload for a reply, note or new conversation. It waits, on no message, until the message that carries it is sent. */
export async function uploadAttachment(env: Env, db: Db, member: SignedInMember, file: IncomingFile, now: Date): Promise<Attachment> {
  return toAttachment(await storeUpload(env, db, member.workspace.id, file, now));
}

/**
 * Any upload that waits for its message: an agent's, or a website visitor's in a chat or
 * an old conversation. Checked, stored, and swept a day later if no message took it.
 */
export async function storeUpload(env: Env, db: Db, workspaceId: Id, file: IncomingFile, now: Date): Promise<typeof attachments.$inferSelect> {
  checkAttachmentAllowed(file);
  const row = await putAttachmentFile(env, workspaceId, file, null, now);
  const [inserted] = await db.insert(attachments).values(row).returning();
  return inserted;
}

export interface StoredFile {
  body: ReadableStream;
  fileName: string;
  contentType: string;
  sizeBytes: number;
}

/** An attachment's file, for a signed-in member of its workspace. Another workspace's attachment is a 404. */
export async function readAttachmentFile(env: Env, db: Db, member: SignedInMember, attachmentId: Id): Promise<StoredFile> {
  const row = await db.query.attachments.findFirst({
    where: and(eq(attachments.workspaceId, member.workspace.id), eq(attachments.id, attachmentId)),
  });
  if (!row) {
    throw notFound("file");
  }
  return openAttachment(env, row);
}

/** The bytes of an attachment someone may already see, from the FILES bucket. */
export async function openAttachment(env: Env, row: typeof attachments.$inferSelect): Promise<StoredFile> {
  const object = await env.FILES.get(row.storageKey);
  if (!object) {
    throw notFound("file");
  }
  return { body: object.body, fileName: row.fileName, contentType: row.contentType, sizeBytes: row.sizeBytes };
}

// ---------- Deleting ----------

/** R2 deletes at most 1,000 keys per call (developers.cloudflare.com/r2/api/workers/workers-api-reference/). */
const R2_KEYS_PER_DELETE = 1000;
/** An upload no message took within this long was abandoned (a reply never sent, an email that failed half-way). */
const UNSENT_UPLOAD_MAX_AGE_HOURS = 24;
/** Abandoned uploads one daily sweep deletes; more wait for the next. */
const UNSENT_UPLOADS_PER_SWEEP = 500;

/** Deletes files from the FILES bucket, in calls of at most R2_KEYS_PER_DELETE keys. */
export async function deleteStoredFiles(env: Env, keys: string[]): Promise<void> {
  for (let start = 0; start < keys.length; start += R2_KEYS_PER_DELETE) {
    await env.FILES.delete(keys.slice(start, start + R2_KEYS_PER_DELETE));
  }
}

/** Deletes every file whose key starts with `prefix`, a listing of up to R2_KEYS_PER_DELETE at a time. */
export async function deleteStoredFilesUnder(env: Env, prefix: string): Promise<void> {
  for (;;) {
    const listing = await env.FILES.list({ prefix, limit: R2_KEYS_PER_DELETE });
    const keys: string[] = [];
    for (const object of listing.objects) {
      keys.push(object.key);
    }
    if (keys.length > 0) {
      await env.FILES.delete(keys);
    }
    if (!listing.truncated) {
      return;
    }
  }
}

/**
 * The daily sweep: uploads that no message took within a day, in every workspace. The
 * file goes first, then the row, so a sweep that stops half-way leaves rows to try again.
 */
export async function deleteUnsentUploads(env: Env, db: Db, now: Date): Promise<void> {
  const cutoff = isoTime(new Date(now.getTime() - UNSENT_UPLOAD_MAX_AGE_HOURS * 60 * 60_000));
  const unsent = await db
    .select({ id: attachments.id, storageKey: attachments.storageKey })
    .from(attachments)
    .where(and(isNull(attachments.messageId), lt(attachments.createdAt, cutoff)))
    .limit(UNSENT_UPLOADS_PER_SWEEP);
  const keys: string[] = [];
  const ids: Id[] = [];
  for (const upload of unsent) {
    keys.push(upload.storageKey);
    ids.push(upload.id);
  }
  await deleteStoredFiles(env, keys);
  const statements: Statement[] = [];
  for (const chunk of chunkIds(ids)) {
    statements.push(db.delete(attachments).where(and(isNull(attachments.messageId), inArray(attachments.id, chunk))));
  }
  await runTogether(db, statements);
}

// ---------- Images ----------

const IMAGE_EXTENSIONS: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/gif": "gif",
  "image/webp": "webp",
};

/** Only a real PNG, JPEG, GIF or WebP gets in: the claimed type and the file's own first bytes must both say so. */
function checkImage(file: IncomingFile): string {
  const notAnImage = new RequestError(415, "That file isn't an image we accept. Upload a PNG, JPG, GIF or WebP.");
  if (!isUploadableImageType(file.contentType)) {
    throw notAnImage;
  }
  const facts = readImageFacts(file.bytes);
  if (!facts) {
    throw notAnImage;
  }
  if (file.bytes.byteLength > MAX_ATTACHMENT_BYTES) {
    throw new RequestError(413, `${file.fileName} is over the ${LIMIT_IN_MB} MB limit.`);
  }
  return facts.contentType;
}

/**
 * Stores an image for an article, reply, logo or photo. Its address is public and
 * unguessable, so the help centre and email clients can show it without signing in.
 */
export async function uploadImage(env: Env, member: SignedInMember, file: IncomingFile): Promise<{ url: string }> {
  const contentType = checkImage(file);
  const imageName = `${newId("img")}.${IMAGE_EXTENSIONS[contentType]}`;
  const workspaceId = member.workspace.id;
  await env.FILES.put(imageStorageKey(workspaceId, imageName), file.bytes, { httpMetadata: { contentType } });
  return { url: `${appOrigin(env)}/api/images/${workspaceId}/${imageName}` };
}

/** A public image, by the address uploadImage gave it. */
export async function readImage(env: Env, workspaceId: Id, imageName: string): Promise<R2ObjectBody> {
  const object = await env.FILES.get(imageStorageKey(workspaceId, imageName));
  if (!object) {
    throw notFound("image");
  }
  return object;
}
