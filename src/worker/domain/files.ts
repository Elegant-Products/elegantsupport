import { and, eq } from "drizzle-orm";
import { attachmentProblem, MAX_ATTACHMENT_BYTES } from "../../shared/attachments";
import { isUploadableImageType } from "../../shared/images";
import type { Attachment, Id } from "../../shared/types";
import type { Db } from "../db/client";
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
  checkAttachmentAllowed(file);
  const row = await putAttachmentFile(env, member.workspace.id, file, null, now);
  const [inserted] = await db.insert(attachments).values(row).returning();
  return toAttachment(inserted);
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
  const object = await env.FILES.get(row.storageKey);
  if (!object) {
    throw notFound("file");
  }
  return { body: object.body, fileName: row.fileName, contentType: row.contentType, sizeBytes: row.sizeBytes };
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
