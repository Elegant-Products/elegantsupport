import { and, eq } from "drizzle-orm";
import PostalMime, { type Email } from "postal-mime";
import type { Id, OriginalEmail } from "../../shared/types";
import type { Db } from "../db/client";
import { emailMessages } from "../db/schema";
import { notFound } from "../lib/errors";

/**
 * A customer's email as it arrived (kept in R2 by domain/inbound-email.ts), for the
 * thread's "View original email". The HTML goes out as the sender wrote it, in JSON and
 * never as a page: the dashboard is what makes it safe to show (web/lib/original-email.ts).
 */

/** Where an HTML email shows one of its own attached images: src="cid:logo@acme". */
const INLINE_IMAGE_ADDRESS = /cid:([^"'\s)>]+)/gi;

/** The email's attached images as data: addresses, by Content-ID without its angle brackets. The parser is asked for their contents as Base64. */
function inlineImages(email: Email): Map<string, string> {
  const images = new Map<string, string>();
  for (const part of email.attachments) {
    if (part.contentId && part.mimeType.startsWith("image/") && typeof part.content === "string") {
      const contentId = part.contentId.replace(/^<|>$/g, "");
      images.set(contentId, `data:${part.mimeType};base64,${part.content}`);
    }
  }
  return images;
}

function withInlineImages(html: string, email: Email): string {
  const images = inlineImages(email);
  return html.replace(INLINE_IMAGE_ADDRESS, (address: string, contentId: string) => {
    // Some mail programs write the @ of a Content-ID as %40.
    return images.get(contentId.replace(/%40/g, "@")) ?? address;
  });
}

export async function readOriginalEmail(env: Env, db: Db, workspaceId: Id, messageId: Id): Promise<OriginalEmail> {
  const record = await db.query.emailMessages.findFirst({
    where: and(eq(emailMessages.workspaceId, workspaceId), eq(emailMessages.messageId, messageId), eq(emailMessages.direction, "inbound")),
  });
  if (!record?.originalStorageKey) {
    throw notFound("email");
  }
  const object = await env.FILES.get(record.originalStorageKey);
  if (!object) {
    throw notFound("email");
  }
  const email = await PostalMime.parse(await object.arrayBuffer(), { attachmentEncoding: "base64" });
  let html: string | null = null;
  if (email.html && email.html.trim() !== "") {
    html = withInlineImages(email.html, email);
  }
  return { html, text: email.text?.trim() ?? "" };
}
