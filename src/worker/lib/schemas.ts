import { z } from "zod";
import { ARTICLE_TITLE_MAX_LENGTH, CATEGORY_DESCRIPTION_MAX_LENGTH, CATEGORY_NAME_MAX_LENGTH, KB_CATEGORY_ICONS } from "../../shared/knowledge-base";
import type { InboxView, KbArticleInput, KbCategoryInput, NewMessageInput, TicketPatch, WidgetMessageInput } from "../../shared/types";

/**
 * zod pieces more than one route checks requests with, and the MCP server's tools
 * (mcp/tools/), which take the same input as the routes they mirror. Each route keeps
 * its own schemas; only the shared parts live here.
 */

/** An image the files area stored (a path on this site) or another https address. Never javascript: or data: URLs. */
export const imageUrlSchema = z
  .string()
  .max(2048)
  .refine((url) => url.startsWith("/") || url.startsWith("https://") || url.startsWith("http://"), "must be a web address");

/** Lower-cased by the domain. */
export const emailSchema = z.email().max(254);

/** A real IANA timezone, like "Europe/London". */
export const timezoneSchema = z.string().min(1).max(64).refine(isTimezone, "must be a timezone like Europe/London");

/** Cloudflare Turnstile's token from a public form (lib/turnstile.ts), at most Siteverify's 2048 characters; null when the form showed no check. */
export const turnstileTokenSchema = z.string().max(2048).nullable();

/**
 * A website widget visitor's token (domain/widget-visitors.ts); null on a first visit.
 * Missing counts as null too: a page opened before the widget kept visitors still sends its form.
 */
export const visitorTokenSchema = z.string().max(128).nullable().default(null);

/** A website visitor attaches fewer files to one message than an agent may (MAX_FILES_PER_MESSAGE). */
const MAX_WIDGET_FILES_PER_MESSAGE = 10;

/** A message from the widget: in a live chat, or a reply in one of the visitor's old conversations. */
export const widgetMessageSchema = z.object({
  body: z.string().max(20_000),
  attachmentIds: z.array(z.string().min(1).max(100)).max(MAX_WIDGET_FILES_PER_MESSAGE),
}) satisfies z.ZodType<WidgetMessageInput>;

function isTimezone(name: string): boolean {
  try {
    new Intl.DateTimeFormat("en", { timeZone: name });
    return true;
  } catch {
    return false;
  }
}

// ---------- Tickets: the REST routes and the MCP tools ----------

export const inboxViewSchema = z.enum(["unassigned", "chats", "mine", "ai", "all", "pending", "snoozed", "closed"]) satisfies z.ZodType<InboxView>;

export const assigneeSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("agent"), agentId: z.string().min(1) }),
  z.object({ kind: z.literal("ai") }),
  z.object({ kind: z.literal("none") }),
]);

export const ticketStatusSchema = z.enum(["open", "pending", "closed"]);

/** More tags than anyone puts on one conversation; the domain looks them up in chunks either way (db/client.ts → selectByIds). */
const MAX_TAGS_PER_TICKET = 100;

/** More files than the composer would ever send with one message. */
const MAX_FILES_PER_MESSAGE = 50;

export const tagIdsSchema = z.array(z.string().min(1)).max(MAX_TAGS_PER_TICKET);

export const ticketPatchSchema = z.object({
  status: ticketStatusSchema.optional(),
  priority: z.enum(["low", "normal", "high", "urgent"]).optional(),
  assignee: assigneeSchema.optional(),
  tagIds: tagIdsSchema.optional(),
  snoozedUntil: z.iso.datetime().nullable().optional(),
}) satisfies z.ZodType<TicketPatch>;

export const attachmentIdsSchema = z.array(z.string().min(1)).max(MAX_FILES_PER_MESSAGE);

export const newMessageSchema = z.object({
  kind: z.enum(["reply", "note"]),
  body: z.string(),
  attachmentIds: attachmentIdsSchema,
}) satisfies z.ZodType<NewMessageInput>;

// ---------- Knowledge base: the REST route and the MCP tools ----------

export const articleInputSchema = z.object({
  id: z.string().min(1).optional(),
  categoryId: z.string().min(1),
  title: z.string().trim().min(1).max(ARTICLE_TITLE_MAX_LENGTH),
  body: z.string(),
  status: z.enum(["draft", "published"]),
}) satisfies z.ZodType<KbArticleInput>;

const categoryIconSchema = z.enum(KB_CATEGORY_ICONS);

export const categoryInputSchema = z.object({
  name: z.string().trim().min(1).max(CATEGORY_NAME_MAX_LENGTH),
  description: z.string().trim().max(CATEGORY_DESCRIPTION_MAX_LENGTH),
  icon: categoryIconSchema,
}) satisfies z.ZodType<KbCategoryInput>;
