import { Hono } from "hono";
import { requirePermission } from "../auth/middleware";
import { readAttachmentFile, readImage, uploadAttachment, uploadImage, type IncomingFile, type StoredFile } from "../domain/files";
import { readOriginalEmail } from "../domain/original-email";
import type { AppEnv } from "../env";
import { RequestError } from "../lib/errors";
import { attachmentDisposition } from "../lib/content-disposition";

/**
 * Uploads and files. Uploads arrive as multipart form data with one "file" field.
 * Attachments are served only to signed-in members of their workspace; images are
 * public by their unguessable address (imageRoutes), so the help centre and email
 * clients can show them.
 */
export const fileRoutes = new Hono<AppEnv>();
export const imageRoutes = new Hono<AppEnv>();

/** Served files never run as a page here: no sniffing, and a sandbox if a browser opens one. */
const SAFE_FILE_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "Content-Security-Policy": "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox",
};

/** The one file in a multipart upload, for the dashboard and the widget alike. */
export async function uploadedFile(request: Request): Promise<IncomingFile> {
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    throw new RequestError(400, "That upload didn't arrive. Try again.");
  }
  const file = form.get("file");
  if (!(file instanceof File)) {
    throw new RequestError(400, "That upload didn't arrive. Try again.");
  }
  return { fileName: file.name, contentType: file.type, bytes: new Uint8Array(await file.arrayBuffer()) };
}

fileRoutes.post("/images", async (context) => {
  const file = await uploadedFile(context.req.raw);
  return context.json(await uploadImage(context.env, context.var.member, file), 201);
});

fileRoutes.post("/attachments", requirePermission("workTickets"), async (context) => {
  const file = await uploadedFile(context.req.raw);
  return context.json(await uploadAttachment(context.env, context.var.db, context.var.member, file, new Date()), 201);
});

/** An attachment as a download, for the dashboard and the widget alike. */
export function attachmentResponse(file: StoredFile): Response {
  return new Response(file.body, {
    headers: {
      ...SAFE_FILE_HEADERS,
      "Content-Type": file.contentType,
      "Content-Length": String(file.sizeBytes),
      "Content-Disposition": attachmentDisposition(file.fileName),
      "Cache-Control": "private, max-age=3600",
    },
  });
}

fileRoutes.get("/attachments/:attachmentId", requirePermission("workTickets"), async (context) => {
  const file = await readAttachmentFile(context.env, context.var.db, context.var.member, context.req.param("attachmentId"));
  return attachmentResponse(file);
});

/** A customer's email as it was sent. JSON, so opening the address never runs the sender's HTML. */
fileRoutes.get("/messages/:messageId/original-email", requirePermission("workTickets"), async (context) => {
  const email = await readOriginalEmail(context.env, context.var.db, context.var.member.workspace.id, context.req.param("messageId"));
  return context.json(email);
});

imageRoutes.get("/images/:workspaceId/:imageName", async (context) => {
  const image = await readImage(context.env, context.req.param("workspaceId"), context.req.param("imageName"));
  return new Response(image.body, {
    headers: {
      ...SAFE_FILE_HEADERS,
      "Content-Type": image.httpMetadata?.contentType ?? "application/octet-stream",
      "Cache-Control": "public, max-age=31536000, immutable",
    },
  });
});
