import { z } from "zod";
import { ARTICLE_TITLE_MAX_LENGTH, CATEGORY_DESCRIPTION_MAX_LENGTH, CATEGORY_NAME_MAX_LENGTH, KB_CATEGORY_ICONS } from "../../shared/knowledge-base";
import { AI_DAILY_CALL_LIMIT_MAX } from "../../shared/ai";
import { HELP_CENTRE_INTRO_MAX_LENGTH, HELP_CENTRE_TITLE_MAX_LENGTH } from "../../shared/help-centre";
import type {
  AiSettingsInput,
  AutoCloseSettings,
  AutomationRuleInput,
  BusinessHours,
  HelpCentreSettingsInput,
  InboxView,
  KbArticleInput,
  KbCategoryInput,
  NewMessageInput,
  ReplyDraftInput,
  SatisfactionSettings,
  TagColor,
  TicketPatch,
  TimeRange,
  WidgetContactMessage,
  WidgetMessageInput,
  WidgetSettingsInput,
  WorkspacePatch,
} from "../../shared/types";
import { isWebsiteHostname, WIDGET_LAUNCHER_LABEL_MAX_LENGTH, WIDGET_WELCOME_MAX_LENGTH } from "../../shared/widget";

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

/** The widget's form, whether it starts a chat (routes/widget-chat.ts) or sends a message (routes/widget-site.ts). */
export const widgetContactSchema = z.object({
  embedKey: z.string().min(1).max(100),
  name: z.string().max(200),
  email: z.string().max(320),
  subject: z.string().max(200),
  message: z.string().max(20_000),
  website: z.string().max(200),
  turnstileToken: turnstileTokenSchema,
  visitorToken: visitorTokenSchema,
}) satisfies z.ZodType<WidgetContactMessage>;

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
  askForRating: z.boolean().optional(),
}) satisfies z.ZodType<TicketPatch>;

export const attachmentIdsSchema = z.array(z.string().min(1)).max(MAX_FILES_PER_MESSAGE);

export const newMessageSchema = z.object({
  kind: z.enum(["reply", "note"]),
  body: z.string(),
  attachmentIds: attachmentIdsSchema,
  finish: z.enum(["closeTicket", "endChat"]).optional(),
  askForRating: z.boolean().optional(),
}) satisfies z.ZodType<NewMessageInput>;

export const replyDraftSchema = newMessageSchema.pick({ kind: true, body: true }) satisfies z.ZodType<ReplyDraftInput>;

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

// ---------- Tags and saved replies: the REST routes and the MCP tools ----------

const TAG_NAME_MAX_LENGTH = 30;

const tagColorSchema = z.enum(["claret", "amber", "green", "blue", "slate", "violet"]) satisfies z.ZodType<TagColor>;

export const newTagSchema = z.object({
  name: z.string().trim().min(1).max(TAG_NAME_MAX_LENGTH),
  color: tagColorSchema,
});

const SAVED_REPLY_NAME_MAX_LENGTH = 60;

export const savedReplySchema = z.object({
  name: z.string().trim().min(1).max(SAVED_REPLY_NAME_MAX_LENGTH),
  body: z.string().trim().min(1),
});

// ---------- Business hours, automation rules and auto-close: the REST routes and the MCP tools ----------

const timeRangeSchema = z.object({ start: z.string(), end: z.string() }) satisfies z.ZodType<TimeRange>;

const businessHoursSchema = z.object({
  timezone: z.string().min(1),
  days: z.object({
    monday: z.array(timeRangeSchema),
    tuesday: z.array(timeRangeSchema),
    wednesday: z.array(timeRangeSchema),
    thursday: z.array(timeRangeSchema),
    friday: z.array(timeRangeSchema),
    saturday: z.array(timeRangeSchema),
    sunday: z.array(timeRangeSchema),
  }),
  holidays: z.array(z.object({ date: z.string(), name: z.string() })),
  awayReply: z.object({ enabled: z.boolean(), answersEmail: z.boolean(), body: z.string() }),
}) satisfies z.ZodType<BusinessHours>;

/** Only the fields to change, and only the weekdays to change. */
export const businessHoursChangesSchema = businessHoursSchema.partial().extend({ days: businessHoursSchema.shape.days.partial().optional() });

const automationConditionSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("mailbox"), mailboxId: z.string().min(1) }),
  z.object({ kind: z.literal("channel"), channel: z.enum(["email", "widget", "chat"]) }),
  z.object({ kind: z.literal("tag"), tagId: z.string().min(1) }),
  z.object({ kind: z.literal("subjectContains"), text: z.string() }),
  z.object({ kind: z.literal("emailDomain"), domain: z.string() }),
  z.object({ kind: z.literal("businessHours"), open: z.boolean() }),
]);

const automationAssigneeSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("agent"), agentId: z.string().min(1) }),
  z.object({ kind: z.literal("team"), teamId: z.string().min(1) }),
]);

const automationActionSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("assign"), to: automationAssigneeSchema }),
  z.object({ kind: z.literal("addTag"), tagId: z.string().min(1) }),
  z.object({ kind: z.literal("setPriority"), priority: z.enum(["low", "normal", "high", "urgent"]) }),
  z.object({ kind: z.literal("setStatus"), status: z.enum(["open", "pending", "closed"]) }),
  z.object({ kind: z.literal("sendSavedReply"), savedReplyId: z.string().min(1) }),
]);

export const automationRuleInputSchema = z.object({
  id: z.string().min(1).optional(),
  name: z.string(),
  enabled: z.boolean(),
  trigger: z.enum(["conversation_created", "customer_replied", "status_changed"]),
  conditions: z.array(automationConditionSchema),
  actions: z.array(automationActionSchema),
}) satisfies z.ZodType<AutomationRuleInput>;

export const automationRuleOrderSchema = z.object({ ruleIds: z.array(z.string().min(1)) });

export const autoCloseSchema = z.object({ enabled: z.boolean(), days: z.number() }) satisfies z.ZodType<AutoCloseSettings>;

// ---------- Workspace settings: the REST routes and the MCP tools ----------

export const workspacePatchSchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  defaultLanguage: z.string().min(2).max(10).optional(),
  timezone: timezoneSchema.optional(),
  brandColor: z
    .string()
    .regex(/^#[0-9a-f]{6}$/i)
    .optional(),
  logoUrl: imageUrlSchema.nullable().optional(),
}) satisfies z.ZodType<WorkspacePatch>;

export const satisfactionSchema = z.object({
  enabled: z.boolean(),
  question: z.string(),
  askForComment: z.boolean(),
  delayHours: z.number(),
}) satisfies z.ZodType<SatisfactionSettings>;

/** More collections than a help centre has; the domain looks them up in chunks either way. */
const MAX_PUBLIC_CATEGORIES = 500;

export const helpCentreSettingsSchema = z.object({
  enabled: z.boolean(),
  title: z.string().trim().min(1).max(HELP_CENTRE_TITLE_MAX_LENGTH),
  intro: z.string().trim().max(HELP_CENTRE_INTRO_MAX_LENGTH),
  publicCategoryIds: z.array(z.string().min(1)).max(MAX_PUBLIC_CATEGORIES),
  contactUs: z.boolean(),
}) satisfies z.ZodType<HelpCentreSettingsInput>;

export const categoryOrderSchema = z.object({
  categoryIds: z.array(z.string().min(1)).max(MAX_PUBLIC_CATEGORIES),
});

const MAX_ORDERED_ARTICLES = 5000;

export const articleOrderSchema = z.object({
  articleIds: z.array(z.string().min(1)).max(MAX_ORDERED_ARTICLES),
});

const widgetFieldRuleSchema = z.enum(["required", "optional", "hidden"]);

export const widgetSettingsSchema = z.object({
  enabled: z.boolean(),
  allowedDomains: z.array(z.string().trim().toLowerCase().refine(isWebsiteHostname, "enter a website address like elegantproducts.ai")),
  layout: z.enum(["tabs", "simple"]),
  position: z.enum(["left", "right"]),
  launcherLabel: z.string().trim().max(WIDGET_LAUNCHER_LABEL_MAX_LENGTH),
  welcomeMessage: z.string().trim().max(WIDGET_WELCOME_MAX_LENGTH),
  articleSuggestions: z.boolean(),
  aiAnswers: z.boolean(),
  nameField: widgetFieldRuleSchema,
  subjectField: widgetFieldRuleSchema,
  attachments: z.boolean(),
  spamProtection: z.boolean(),
  liveChat: z.boolean(),
  aiFirstResponder: z.boolean(),
}) satisfies z.ZodType<WidgetSettingsInput>;

const API_KEY_MAX_LENGTH = 500;

export const aiSettingsSchema = z.object({
  enabled: z.boolean(),
  provider: z.enum(["openai", "anthropic"]),
  model: z.string().trim().min(1).max(100),
  mode: z.enum(["draft_only", "resolve_simple"]),
  useKnowledgeBase: z.boolean(),
  handoffMessage: z.string().trim().max(500),
  dailyCallLimit: z.number().int().min(1).max(AI_DAILY_CALL_LIMIT_MAX),
  apiKey: z.string().trim().min(1).max(API_KEY_MAX_LENGTH).optional(),
  removeApiKey: z.boolean(),
}) satisfies z.ZodType<AiSettingsInput>;
