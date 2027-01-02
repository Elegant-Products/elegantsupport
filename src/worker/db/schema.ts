import { foreignKey, index, integer, primaryKey, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import { sql } from "drizzle-orm";
import type {
  AgentAvailability,
  AgentPreferences,
  ArticleStatus,
  AutomationAction,
  AutomationCondition,
  AutomationTrigger,
  ConversationEvent,
  DataExportStatus,
  KbCategoryIcon,
  MessageDelivery,
  Mailbox,
  MessageKind,
  NewMessageInput,
  NotificationKind,
  OutboxEmail,
  SatisfactionScore,
  StoreConnectorId,
  StoreCustomerSnapshot,
  TagColor,
  TicketChannel,
  TicketPriority,
  TicketStatus,
  WebhookDeliveryTrigger,
  WebhookEvent,
} from "../../shared/types";
import type { ZipEntryRecord } from "../../shared/zip";

/**
 * The whole database, one table per entity in src/shared/types.ts. The SQL that
 * creates it is written by hand in migrations/; keep the two in step.
 *
 * - Every row belongs to a workspace (workspace_id), and every query filters by it.
 * - Ids are text: "<prefix>_<random>" (lib/ids.ts); the seed keeps the mock's ids.
 * - Times are ISO 8601 strings in UTC, written by the Worker, so they sort as text.
 * - Records that go to Trash have trashed_at; null while they aren't in Trash.
 * - Cloud-only records (billing, imports, integrations, custom domains) live in the
 *   private cloud repo's own tables. Custom roles are rows in roles, like the built-in ones.
 */

const workspaceId = () =>
  text("workspace_id")
    .notNull()
    .references(() => workspaces.id, { onDelete: "cascade" });

// ---------- Workspaces, people and access ----------

export const workspaces = sqliteTable("workspaces", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  defaultLanguage: text("default_language").notNull(),
  timezone: text("timezone").notNull(),
  brandColor: text("brand_color").notNull(),
  logoUrl: text("logo_url"),
  /** The last ticket number given (domain/conversations.ts → takeTicketNumber); never goes down. */
  lastTicketNumber: integer("last_ticket_number").notNull().default(0),
  createdAt: text("created_at").notNull(),
  /** Set while a host keeps the workspace closed: nothing reaches it (db/open-workspaces.ts). Null on every open one. */
  closedAt: text("closed_at"),
});

/**
 * A person who can sign in. One person can be an agent in several workspaces (cloud).
 * An invited person who has never set a password has a null password_hash.
 */
export const users = sqliteTable("users", {
  id: text("id").primaryKey(),
  /** Stored lower-case. */
  email: text("email").notNull().unique(),
  name: text("name").notNull(),
  jobTitle: text("job_title").notNull(),
  avatarUrl: text("avatar_url"),
  /** A new address waiting for its confirmation link to be opened. */
  pendingEmail: text("pending_email"),
  /** auth/passwords.ts encodes the algorithm, iterations, salt and hash in one string. */
  passwordHash: text("password_hash"),
  createdAt: text("created_at").notNull(),
});

/** Owner, Admin, Agent, and (cloud) custom roles. Ids are unique within a workspace: every workspace has "owner", "admin" and "agent". */
export const roles = sqliteTable(
  "roles",
  {
    workspaceId: workspaceId(),
    id: text("id").notNull(),
    name: text("name").notNull(),
    description: text("description").notNull(),
    /** Read through toRole (domain/workspace.ts), which drops any permission the server doesn't know. Built-in roles take theirs from auth/permissions.ts. */
    permissions: text("permissions", { mode: "json" }).$type<string[]>().notNull(),
    builtIn: integer("built_in", { mode: "boolean" }).notNull(),
    trashedAt: text("trashed_at"),
  },
  (table) => [primaryKey({ columns: [table.workspaceId, table.id] })],
);

/** A person's place in one workspace: their role, availability, signature and preferences. */
export const agents = sqliteTable(
  "agents",
  {
    id: text("id").primaryKey(),
    workspaceId: workspaceId(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    roleId: text("role_id").notNull(),
    status: text("status").$type<"active" | "invited">().notNull(),
    availability: text("availability").$type<AgentAvailability>().notNull(),
    /** Markdown with variables (shared/signature.ts). Empty means none. */
    signature: text("signature").notNull(),
    preferences: text("preferences", { mode: "json" }).$type<AgentPreferences>().notNull(),
    setupChecklistDismissed: integer("setup_checklist_dismissed", { mode: "boolean" }).notNull(),
    createdAt: text("created_at").notNull(),
    trashedAt: text("trashed_at"),
  },
  (table) => [
    uniqueIndex("agents_workspace_user").on(table.workspaceId, table.userId),
    foreignKey({ columns: [table.workspaceId, table.roleId], foreignColumns: [roles.workspaceId, roles.id] }),
  ],
);

export const teams = sqliteTable(
  "teams",
  {
    id: text("id").primaryKey(),
    workspaceId: workspaceId(),
    name: text("name").notNull(),
    description: text("description").notNull(),
    createdAt: text("created_at").notNull(),
    trashedAt: text("trashed_at"),
  },
  (table) => [index("teams_workspace").on(table.workspaceId)],
);

export const teamMembers = sqliteTable(
  "team_members",
  {
    workspaceId: workspaceId(),
    teamId: text("team_id")
      .notNull()
      .references(() => teams.id, { onDelete: "cascade" }),
    agentId: text("agent_id")
      .notNull()
      .references(() => agents.id, { onDelete: "cascade" }),
  },
  (table) => [primaryKey({ columns: [table.teamId, table.agentId] }), index("team_members_agent").on(table.agentId)],
);

/** A signed-in browser. The cookie holds the token; only its SHA-256 hash is stored. */
export const sessions = sqliteTable(
  "sessions",
  {
    id: text("id").primaryKey(),
    tokenHash: text("token_hash").notNull().unique(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /**
     * The workspace this session works in. The cloud's workspace switcher changes it.
     * Null for a cloud account with no workspace left, which may only create one.
     */
    workspaceId: text("workspace_id").references(() => workspaces.id, { onDelete: "set null" }),
    createdAt: text("created_at").notNull(),
    expiresAt: text("expires_at").notNull(),
  },
  (table) => [index("sessions_user").on(table.userId)],
);

/** Password tries, kept for the sign-in limit (auth/sign-in-limit.ts): each is counted before its password is checked, and a right one is removed. */
export const signInFailures = sqliteTable(
  "sign_in_failures",
  {
    id: text("id").primaryKey(),
    email: text("email").notNull(),
    ipAddress: text("ip_address"),
    createdAt: text("created_at").notNull(),
  },
  (table) => [index("sign_in_failures_email").on(table.email, table.createdAt), index("sign_in_failures_ip").on(table.ipAddress, table.createdAt)],
);

/** Password reset links. They work once, for an hour. */
/**
 * The address a self-hosted install was set up on (migration 0022), for links while
 * APP_URL is empty (lib/app-url.ts). One row, id 1, written once by first-run setup.
 */
export const installAddress = sqliteTable("install_address", {
  id: integer("id").primaryKey(),
  origin: text("origin").notNull(),
  savedAt: text("saved_at").notNull(),
});

/** A device an agent turned push notifications on for (domain/push.ts). */
export const pushDevices = sqliteTable(
  "push_devices",
  {
    id: text("id").primaryKey(),
    workspaceId: workspaceId(),
    agentId: text("agent_id")
      .notNull()
      .references(() => agents.id, { onDelete: "cascade" }),
    /** The browser's push service address for this device, or the mobile app's Expo push token. */
    endpoint: text("endpoint").notNull(),
    /** The browser's public key and auth secret, base64url: push messages are encrypted to them. Null for the mobile app. */
    p256dh: text("p256dh"),
    auth: text("auth"),
    /** Which browser and system, like "Chrome on macOS", so the agent can tell devices apart. */
    label: text("label").notNull(),
    createdAt: text("created_at").notNull(),
    lastUsedAt: text("last_used_at").notNull(),
  },
  (table) => [uniqueIndex("push_devices_agent_endpoint").on(table.agentId, table.endpoint)],
);

/** The install's push key pair (VAPID). The private key is encrypted (lib/secret-box.ts). One row at most. */
export const pushKeys = sqliteTable("push_keys", {
  id: integer("id").primaryKey(),
  publicKey: text("public_key").notNull(),
  privateKey: text("private_key").notNull(),
  createdAt: text("created_at").notNull(),
});

/**
 * The three account links below keep their token's SHA-256 only once their email has
 * gone: the sending job makes the token (domain/account-emails.ts). Null until then.
 */
export const passwordResets = sqliteTable("password_resets", {
  id: text("id").primaryKey(),
  tokenHash: text("token_hash").unique(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  createdAt: text("created_at").notNull(),
  expiresAt: text("expires_at").notNull(),
  usedAt: text("used_at"),
});

/** Invite links. The invited agent row exists from the moment of the invite, with status "invited". */
export const invites = sqliteTable("invites", {
  id: text("id").primaryKey(),
  tokenHash: text("token_hash").unique(),
  workspaceId: workspaceId(),
  agentId: text("agent_id")
    .notNull()
    .references(() => agents.id, { onDelete: "cascade" }),
  inviterAgentId: text("inviter_agent_id").references(() => agents.id, { onDelete: "set null" }),
  createdAt: text("created_at").notNull(),
  expiresAt: text("expires_at").notNull(),
  acceptedAt: text("accepted_at"),
});

/** Confirmation links for a new email address; the address itself waits in users.pending_email. */
export const emailChanges = sqliteTable("email_changes", {
  id: text("id").primaryKey(),
  tokenHash: text("token_hash").unique(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  newEmail: text("new_email").notNull(),
  createdAt: text("created_at").notNull(),
  expiresAt: text("expires_at").notNull(),
});

// ---------- Mailboxes, tags and customers ----------

export const mailboxes = sqliteTable(
  "mailboxes",
  {
    id: text("id").primaryKey(),
    workspaceId: workspaceId(),
    name: text("name").notNull(),
    supportAddress: text("support_address").notNull(),
    forwardingAddress: text("forwarding_address").notNull().unique(),
    forwardingVerified: integer("forwarding_verified", { mode: "boolean" }).notNull(),
    /** Set when the link emailed to the support address is opened. Replies go out from the address only then. */
    supportAddressConfirmed: integer("support_address_confirmed", { mode: "boolean" }).notNull(),
    outboundStatus: text("outbound_status").$type<Mailbox["outboundStatus"]>().notNull(),
    createdAt: text("created_at").notNull(),
  },
  (table) => [
    index("mailboxes_workspace").on(table.workspaceId),
    // One workspace at most may send from an address, across the whole install.
    uniqueIndex("mailboxes_confirmed_support_address")
      .on(sql`lower(${table.supportAddress})`)
      .where(sql`support_address_confirmed = 1`),
  ],
);

/** Confirmation links for a mailbox's support address, like email_changes. The token's hash is set when the email goes. */
export const mailboxConfirmations = sqliteTable("mailbox_confirmations", {
  id: text("id").primaryKey(),
  tokenHash: text("token_hash").unique(),
  workspaceId: workspaceId(),
  mailboxId: text("mailbox_id")
    .notNull()
    .references(() => mailboxes.id, { onDelete: "cascade" }),
  createdAt: text("created_at").notNull(),
  expiresAt: text("expires_at").notNull(),
});

export const tags = sqliteTable(
  "tags",
  {
    id: text("id").primaryKey(),
    workspaceId: workspaceId(),
    name: text("name").notNull(),
    color: text("color").$type<TagColor>().notNull(),
    trashedAt: text("trashed_at"),
  },
  (table) => [index("tags_workspace").on(table.workspaceId)],
);

export const customers = sqliteTable(
  "customers",
  {
    id: text("id").primaryKey(),
    workspaceId: workspaceId(),
    name: text("name").notNull(),
    /** Stored lower-case; one customer per address in a workspace. */
    email: text("email").notNull(),
    company: text("company"),
    createdAt: text("created_at").notNull(),
    lastSeenAt: text("last_seen_at"),
    trashedAt: text("trashed_at"),
  },
  (table) => [uniqueIndex("customers_workspace_email").on(table.workspaceId, table.email)],
);

// ---------- Tickets and messages ----------

export const tickets = sqliteTable(
  "tickets",
  {
    id: text("id").primaryKey(),
    workspaceId: workspaceId(),
    number: integer("number").notNull(),
    subject: text("subject").notNull(),
    status: text("status").$type<TicketStatus>().notNull(),
    priority: text("priority").$type<TicketPriority>().notNull(),
    /** The Assignee union in two columns: "none" and "ai" leave assignee_agent_id null. */
    assigneeKind: text("assignee_kind").$type<"agent" | "ai" | "none">().notNull(),
    assigneeAgentId: text("assignee_agent_id").references(() => agents.id),
    mailboxId: text("mailbox_id")
      .notNull()
      .references(() => mailboxes.id),
    channel: text("channel").$type<TicketChannel>().notNull(),
    customerId: text("customer_id")
      .notNull()
      .references(() => customers.id),
    /** First line of the latest reply or customer message. */
    preview: text("preview").notNull(),
    lastMessageAt: text("last_message_at").notNull(),
    messageCount: integer("message_count").notNull(),
    unread: integer("unread", { mode: "boolean" }).notNull(),
    /** The LiveChat object in columns; chat_status is null for email and widget-form tickets. */
    chatStatus: text("chat_status").$type<"waiting" | "active" | "ended">(),
    chatCustomerOnline: integer("chat_customer_online", { mode: "boolean" }).notNull(),
    chatWaitingSince: text("chat_waiting_since"),
    chatCustomerTyping: integer("chat_customer_typing", { mode: "boolean" }).notNull(),
    /** The contact form or chat that started it passed Turnstile (domain/automatic-replies.ts). */
    turnstilePassed: integer("turnstile_passed", { mode: "boolean" }).notNull().default(false),
    /** An email started it for its Reply-To address, not its sender: a website form's visitor. The address is unconfirmed. */
    customerFromReplyTo: integer("customer_from_reply_to", { mode: "boolean" }).notNull().default(false),
    /** The website widget visitor who started it (domain/widget-visitors.ts); null for email and the help centre's form. */
    widgetVisitorId: text("widget_visitor_id").references(() => widgetVisitors.id, { onDelete: "set null" }),
    snoozedUntil: text("snoozed_until"),
    mergedIntoTicketId: text("merged_into_ticket_id"),
    createdAt: text("created_at").notNull(),
    /** When the ticket was last closed; null while it isn't. Written with the status by statusColumns (domain/ticket-status.ts). */
    closedAt: text("closed_at"),
    trashedAt: text("trashed_at"),
  },
  (table) => [
    uniqueIndex("tickets_workspace_number").on(table.workspaceId, table.number),
    index("tickets_workspace_status").on(table.workspaceId, table.status),
    index("tickets_workspace_closed")
      .on(table.workspaceId, table.closedAt)
      .where(sql`closed_at IS NOT NULL`),
    index("tickets_workspace_created").on(table.workspaceId, table.createdAt),
    index("tickets_workspace_unread").on(table.workspaceId, table.unread),
    index("tickets_customer").on(table.customerId),
    index("tickets_widget_visitor")
      .on(table.widgetVisitorId)
      .where(sql`widget_visitor_id IS NOT NULL`),
    foreignKey({ columns: [table.mergedIntoTicketId], foreignColumns: [table.id] }),
  ],
);

/** Which tags a ticket has. A link to a tag in Trash is kept, so the tag comes back when it is restored. */
export const ticketTags = sqliteTable(
  "ticket_tags",
  {
    workspaceId: workspaceId(),
    ticketId: text("ticket_id")
      .notNull()
      .references(() => tickets.id, { onDelete: "cascade" }),
    tagId: text("tag_id")
      .notNull()
      .references(() => tags.id, { onDelete: "cascade" }),
  },
  (table) => [primaryKey({ columns: [table.ticketId, table.tagId] }), index("ticket_tags_tag").on(table.tagId)],
);

export const messages = sqliteTable(
  "messages",
  {
    id: text("id").primaryKey(),
    workspaceId: workspaceId(),
    ticketId: text("ticket_id")
      .notNull()
      .references(() => tickets.id, { onDelete: "cascade" }),
    kind: text("kind").$type<MessageKind>().notNull(),
    /** An agent, a customer, "ai", a rule's id or "automation"; see Message.authorId. */
    authorId: text("author_id").notNull(),
    authorName: text("author_name").notNull(),
    body: text("body").notNull(),
    event: text("event").$type<ConversationEvent>(),
    eventTicketId: text("event_ticket_id").references(() => tickets.id, { onDelete: "set null" }),
    eventDetail: text("event_detail"),
    ratingScore: text("rating_score").$type<SatisfactionScore>(),
    ratingComment: text("rating_comment"),
    signature: text("signature"),
    /** An email reply's delivery (domain/email-delivery.ts): null until sent and for everything that isn't one. */
    deliveryStatus: text("delivery_status").$type<MessageDelivery["status"]>(),
    /** Why a failed reply didn't arrive, in the provider's words. */
    deliveryProblem: text("delivery_problem"),
    /** Postmark's MessageID for the reply, which its bounce and spam complaint webhooks name. */
    providerMessageId: text("provider_message_id"),
    /** A customer email's sender, when that isn't the ticket's customer (domain/customer-messages.ts, domain/inbound-email.ts). */
    senderEmail: text("sender_email"),
    createdAt: text("created_at").notNull(),
  },
  (table) => [
    index("messages_ticket").on(table.ticketId, table.createdAt),
    index("messages_workspace_author").on(table.workspaceId, table.authorId),
    index("messages_provider_message")
      .on(table.providerMessageId)
      .where(sql`provider_message_id IS NOT NULL`),
    // A conversation is rated once (domain/thread.ts → addRatingEvent).
    uniqueIndex("messages_one_rating")
      .on(table.ticketId)
      .where(sql`event = 'rated'`),
  ],
);

/** The reply or note a teammate is still writing on a ticket: one each, seen only by them. */
export const replyDrafts = sqliteTable(
  "reply_drafts",
  {
    workspaceId: workspaceId(),
    ticketId: text("ticket_id")
      .notNull()
      .references(() => tickets.id, { onDelete: "cascade" }),
    agentId: text("agent_id")
      .notNull()
      .references(() => agents.id, { onDelete: "cascade" }),
    kind: text("kind").$type<NewMessageInput["kind"]>().notNull(),
    body: text("body").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.ticketId, table.agentId] }),
    index("reply_drafts_agent").on(table.agentId),
    index("reply_drafts_workspace").on(table.workspaceId),
  ],
);

/** When each teammate last had the ticket on screen (domain/notification-emails.ts). */
export const ticketViews = sqliteTable(
  "ticket_views",
  {
    workspaceId: workspaceId(),
    ticketId: text("ticket_id")
      .notNull()
      .references(() => tickets.id, { onDelete: "cascade" }),
    agentId: text("agent_id")
      .notNull()
      .references(() => agents.id, { onDelete: "cascade" }),
    viewedAt: text("viewed_at").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.ticketId, table.agentId] }),
    index("ticket_views_agent").on(table.agentId),
    index("ticket_views_workspace").on(table.workspaceId),
  ],
);

/** A file in R2. message_id is null between the upload and the message it goes with. */
export const attachments = sqliteTable(
  "attachments",
  {
    id: text("id").primaryKey(),
    workspaceId: workspaceId(),
    messageId: text("message_id").references(() => messages.id, { onDelete: "cascade" }),
    fileName: text("file_name").notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    contentType: text("content_type").notNull(),
    width: integer("width"),
    height: integer("height"),
    /** Where the file is in the FILES bucket. */
    storageKey: text("storage_key").notNull(),
    createdAt: text("created_at").notNull(),
  },
  (table) => [index("attachments_message").on(table.messageId)],
);

export const notifications = sqliteTable(
  "notifications",
  {
    id: text("id").primaryKey(),
    workspaceId: workspaceId(),
    /** Who it is for. */
    agentId: text("agent_id")
      .notNull()
      .references(() => agents.id, { onDelete: "cascade" }),
    kind: text("kind").$type<NotificationKind>().notNull(),
    ticketId: text("ticket_id")
      .notNull()
      .references(() => tickets.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    body: text("body").notNull(),
    read: integer("read", { mode: "boolean" }).notNull(),
    createdAt: text("created_at").notNull(),
  },
  (table) => [index("notifications_agent").on(table.agentId, table.createdAt)],
);

export const savedReplies = sqliteTable(
  "saved_replies",
  {
    id: text("id").primaryKey(),
    workspaceId: workspaceId(),
    name: text("name").notNull(),
    body: text("body").notNull(),
    usageCount: integer("usage_count").notNull(),
    createdAt: text("created_at").notNull(),
    trashedAt: text("trashed_at"),
  },
  (table) => [index("saved_replies_workspace").on(table.workspaceId)],
);

// ---------- Knowledge base ----------

export const kbCategories = sqliteTable(
  "kb_categories",
  {
    id: text("id").primaryKey(),
    workspaceId: workspaceId(),
    name: text("name").notNull(),
    slug: text("slug").notNull(),
    description: text("description").notNull(),
    icon: text("icon").$type<KbCategoryIcon>().notNull(),
    /** The knowledge base's order, smallest first. */
    position: integer("position").notNull(),
  },
  (table) => [uniqueIndex("kb_categories_workspace_slug").on(table.workspaceId, table.slug)],
);

/** A category's earlier help centre addresses, kept when it's renamed so /collections/<old slug> redirects. */
export const kbCategoryOldSlugs = sqliteTable(
  "kb_category_old_slugs",
  {
    workspaceId: workspaceId(),
    slug: text("slug").notNull(),
    categoryId: text("category_id")
      .notNull()
      .references(() => kbCategories.id, { onDelete: "cascade" }),
  },
  (table) => [primaryKey({ columns: [table.workspaceId, table.slug] }), index("kb_category_old_slugs_category").on(table.categoryId)],
);

export const kbArticles = sqliteTable(
  "kb_articles",
  {
    id: text("id").primaryKey(),
    workspaceId: workspaceId(),
    categoryId: text("category_id")
      .notNull()
      .references(() => kbCategories.id),
    title: text("title").notNull(),
    slug: text("slug").notNull(),
    /** Markdown. */
    body: text("body").notNull(),
    status: text("status").$type<ArticleStatus>().notNull(),
    /** Its place in its category, lowest first. */
    position: integer("position").notNull(),
    authorAgentId: text("author_agent_id").references(() => agents.id, { onDelete: "set null" }),
    views: integer("views").notNull(),
    /** Answers to the help centre's "Was this helpful?". */
    helpfulCount: integer("helpful_count").notNull(),
    notHelpfulCount: integer("not_helpful_count").notNull(),
    updatedAt: text("updated_at").notNull(),
    trashedAt: text("trashed_at"),
  },
  (table) => [uniqueIndex("kb_articles_workspace_slug").on(table.workspaceId, table.slug), index("kb_articles_category").on(table.categoryId)],
);

/** An article's earlier help centre addresses, kept when it's renamed so /articles/<old slug> redirects. */
export const kbArticleOldSlugs = sqliteTable(
  "kb_article_old_slugs",
  {
    workspaceId: workspaceId(),
    slug: text("slug").notNull(),
    articleId: text("article_id")
      .notNull()
      .references(() => kbArticles.id, { onDelete: "cascade" }),
  },
  (table) => [primaryKey({ columns: [table.workspaceId, table.slug] }), index("kb_article_old_slugs_article").on(table.articleId)],
);

/**
 * A preview link for a help centre that's off (domain/help-centre-preview.ts). The link
 * carries the random token; only its SHA-256 is stored. Short-lived, for one workspace.
 */
export const helpCentrePreviews = sqliteTable(
  "help_centre_previews",
  {
    tokenHash: text("token_hash").primaryKey(),
    workspaceId: workspaceId(),
    createdAt: text("created_at").notNull(),
    expiresAt: text("expires_at").notNull(),
  },
  (table) => [index("help_centre_previews_expires_at").on(table.expiresAt)],
);

// ---------- Settings ----------

/**
 * A workspace's settings documents, one row per kind, as JSON: "helpCentre", "widget",
 * "ai", "satisfaction", "businessHours" and "autoClose". A missing row means the defaults.
 * Each kind is read and written by its own domain module, which owns its shape.
 */
export const workspaceSettings = sqliteTable(
  "workspace_settings",
  {
    workspaceId: workspaceId(),
    kind: text("kind").notNull(),
    value: text("value", { mode: "json" }).notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.workspaceId, table.kind] }),
    // The widget's embed key, which every public widget call looks up (domain/widget-access.ts).
    index("workspace_settings_embed_key").on(sql`json_extract(${table.value}, '$.embedKey')`),
  ],
);

// ---------- Automations ----------

export const automationRules = sqliteTable(
  "automation_rules",
  {
    id: text("id").primaryKey(),
    workspaceId: workspaceId(),
    name: text("name").notNull(),
    enabled: integer("enabled", { mode: "boolean" }).notNull(),
    trigger: text("trigger").$type<AutomationTrigger>().notNull(),
    conditions: text("conditions", { mode: "json" }).$type<AutomationCondition[]>().notNull(),
    actions: text("actions", { mode: "json" }).$type<AutomationAction[]>().notNull(),
    /** The order rules run in, smallest first. */
    position: integer("position").notNull(),
    lastRunAt: text("last_run_at"),
    runCount: integer("run_count").notNull(),
    trashedAt: text("trashed_at"),
  },
  (table) => [index("automation_rules_workspace").on(table.workspaceId, table.position)],
);

/** Whose turn it was last in each team, for rules that assign to a team (round-robin). */
export const automationRoundRobin = sqliteTable("automation_round_robin", {
  workspaceId: workspaceId(),
  teamId: text("team_id")
    .primaryKey()
    .references(() => teams.id, { onDelete: "cascade" }),
  lastAgentId: text("last_agent_id")
    .notNull()
    .references(() => agents.id, { onDelete: "cascade" }),
});

// ---------- Satisfaction ratings ----------

/** A rating email's link: the token is in the email, only its hash is kept. The id is the job that sent it. */
export const ratingRequests = sqliteTable(
  "rating_requests",
  {
    id: text("id").primaryKey(),
    workspaceId: workspaceId(),
    ticketId: text("ticket_id")
      .notNull()
      .references(() => tickets.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull().unique(),
    createdAt: text("created_at").notNull(),
    expiresAt: text("expires_at").notNull(),
  },
  (table) => [index("rating_requests_ticket").on(table.ticketId)],
);

// ---------- API keys, MCP and webhooks ----------

export const apiKeys = sqliteTable(
  "api_keys",
  {
    id: text("id").primaryKey(),
    workspaceId: workspaceId(),
    /** The agent the key acts as. */
    agentId: text("agent_id")
      .notNull()
      .references(() => agents.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    /** The start of the key, shown in the list. */
    prefix: text("prefix").notNull(),
    secretHash: text("secret_hash").notNull().unique(),
    createdAt: text("created_at").notNull(),
    lastUsedAt: text("last_used_at"),
  },
  (table) => [index("api_keys_workspace").on(table.workspaceId)],
);

/** An app a person connected over MCP: one OAuth grant. mcpConnectionWorkspaces says where it may work. */
export const mcpConnections = sqliteTable(
  "mcp_connections",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** The id the OAuth grant is stored under: the person's, or an agent's for a connection made before one could reach several workspaces. */
    grantOwnerId: text("grant_owner_id").notNull(),
    /** The OAuth app this connection is a grant for. Connecting the same app again replaces the row. */
    clientId: text("client_id").notNull(),
    clientName: text("client_name").notNull(),
    connectedAt: text("connected_at").notNull(),
  },
  (table) => [index("mcp_connections_user").on(table.userId)],
);

/** A workspace a connected app may work in, as the person's agent there. */
export const mcpConnectionWorkspaces = sqliteTable(
  "mcp_connection_workspaces",
  {
    connectionId: text("connection_id")
      .notNull()
      .references(() => mcpConnections.id, { onDelete: "cascade" }),
    workspaceId: workspaceId(),
    agentId: text("agent_id")
      .notNull()
      .references(() => agents.id, { onDelete: "cascade" }),
    lastUsedAt: text("last_used_at"),
  },
  (table) => [
    primaryKey({ columns: [table.connectionId, table.workspaceId] }),
    index("mcp_connection_workspaces_workspace").on(table.workspaceId),
    index("mcp_connection_workspaces_agent").on(table.agentId),
  ],
);

/**
 * The MCP sign-in's OAuth records (apps, consent pages in progress, grants, hashed
 * tokens), in the shape of Cloudflare KV: mcp/oauth-store.ts. The one table without a
 * workspace_id: an app registers once for the whole install.
 */
export const oauthRecords = sqliteTable(
  "oauth_records",
  {
    key: text("key").primaryKey(),
    value: text("value").notNull(),
    /** JSON, or null when the record was stored without any. */
    metadata: text("metadata"),
    /** Unix seconds; null keeps the record until it is deleted. */
    expiresAt: integer("expires_at"),
  },
  (table) => [index("oauth_records_expires_at").on(table.expiresAt)],
);

export const webhookEndpoints = sqliteTable(
  "webhook_endpoints",
  {
    id: text("id").primaryKey(),
    workspaceId: workspaceId(),
    url: text("url").notNull(),
    events: text("events", { mode: "json" }).$type<WebhookEvent[]>().notNull(),
    enabled: integer("enabled", { mode: "boolean" }).notNull(),
    /** Kept to sign each delivery; the API only ever returns its last four characters after it is created or rolled. */
    secret: text("secret").notNull(),
    createdAt: text("created_at").notNull(),
    trashedAt: text("trashed_at"),
    /** Events in a row that failed after every retry. At 5 the endpoint is turned off. */
    failedEventsInRow: integer("failed_events_in_row").notNull().default(0),
  },
  (table) => [index("webhook_endpoints_workspace").on(table.workspaceId)],
);

export const webhookDeliveries = sqliteTable(
  "webhook_deliveries",
  {
    id: text("id").primaryKey(),
    workspaceId: workspaceId(),
    endpointId: text("endpoint_id")
      .notNull()
      .references(() => webhookEndpoints.id, { onDelete: "cascade" }),
    event: text("event").$type<WebhookEvent>().notNull(),
    trigger: text("trigger").$type<WebhookDeliveryTrigger>().notNull(),
    succeeded: integer("succeeded", { mode: "boolean" }).notNull(),
    /** Null when the endpoint didn't answer in time. */
    responseCode: integer("response_code"),
    durationMs: integer("duration_ms").notNull(),
    requestBody: text("request_body").notNull(),
    responseBody: text("response_body").notNull(),
    at: text("at").notNull(),
  },
  (table) => [index("webhook_deliveries_endpoint").on(table.endpointId, table.at)],
);

// ---------- Website widget: live chat ----------

/**
 * A chat started from the website widget. The widget keeps the random token and
 * sends it with each call; only its SHA-256 is stored. One per chat ticket.
 */
export const widgetChatSessions = sqliteTable(
  "widget_chat_sessions",
  {
    tokenHash: text("token_hash").primaryKey(),
    workspaceId: workspaceId(),
    ticketId: text("ticket_id")
      .notNull()
      .references(() => tickets.id, { onDelete: "cascade" }),
    createdAt: text("created_at").notNull(),
    expiresAt: text("expires_at").notNull(),
  },
  (table) => [index("widget_chat_sessions_ticket").on(table.ticketId)],
);

/** The websites the widget has loaded on, allowed or not (domain/widget-sites.ts). */
export const widgetSites = sqliteTable(
  "widget_sites",
  {
    id: text("id").primaryKey(),
    workspaceId: workspaceId(),
    hostname: text("hostname").notNull(),
    firstSeenAt: text("first_seen_at").notNull(),
    lastSeenAt: text("last_seen_at").notNull(),
  },
  (table) => [uniqueIndex("widget_sites_workspace_hostname").on(table.workspaceId, table.hostname), index("widget_sites_last_seen").on(table.lastSeenAt)],
);

/**
 * A website widget's returning visitor. The widget keeps the token in the visitor's
 * browser; it shows the tickets the visitor started from there, and once they type the
 * code emailed to an address (pending_email until then), every ticket of that address.
 */
export const widgetVisitors = sqliteTable(
  "widget_visitors",
  {
    id: text("id").primaryKey(),
    workspaceId: workspaceId(),
    tokenHash: text("token_hash").notNull().unique(),
    verifiedEmail: text("verified_email"),
    pendingEmail: text("pending_email"),
    codeHash: text("code_hash"),
    codeExpiresAt: text("code_expires_at"),
    codeAttempts: integer("code_attempts").notNull().default(0),
    createdAt: text("created_at").notNull(),
    lastSeenAt: text("last_seen_at").notNull(),
    /** Moves a year ahead whenever the visitor comes back. */
    expiresAt: text("expires_at").notNull(),
  },
  (table) => [index("widget_visitors_expires").on(table.expiresAt)],
);

// ---------- Background jobs ----------

/**
 * Work for later, done by the once-a-minute cron (jobs/run-jobs.ts): a snooze ending,
 * a satisfaction email, a webhook retry. `kind` picks the handler in jobs/handlers.ts.
 */
export const jobs = sqliteTable(
  "jobs",
  {
    id: text("id").primaryKey(),
    workspaceId: workspaceId(),
    kind: text("kind").notNull(),
    payload: text("payload", { mode: "json" }).notNull(),
    /** Not before this time. */
    runAt: text("run_at").notNull(),
    /** "dead" ran out of tries and is never run again; it stays for a look. */
    status: text("status").$type<"pending" | "running" | "done" | "dead">().notNull(),
    attempts: integer("attempts").notNull(),
    lastError: text("last_error"),
    createdAt: text("created_at").notNull(),
    /** The cron run that holds a running job. Only that run may finish it. */
    claimedBy: text("claimed_by"),
    /** A running job whose lease has ended was abandoned, and is claimed again. */
    leaseUntil: text("lease_until"),
  },
  (table) => [index("jobs_due").on(table.status, table.runAt), index("jobs_lease").on(table.status, table.leaseUntil)],
);

// ---------- Email in and out ----------

/**
 * Every email that belongs to a ticket, by its Message-ID header: customer mail that
 * came in (with the original kept in R2) and replies that went out. A customer's reply
 * names earlier Message-IDs in In-Reply-To and References, which is how it finds its ticket.
 */
export const emailMessages = sqliteTable(
  "email_messages",
  {
    id: text("id").primaryKey(),
    workspaceId: workspaceId(),
    ticketId: text("ticket_id")
      .notNull()
      .references(() => tickets.id, { onDelete: "cascade" }),
    messageId: text("message_id").references(() => messages.id, { onDelete: "cascade" }),
    direction: text("direction").$type<"inbound" | "outbound">().notNull(),
    /** Without the angle brackets. */
    headerMessageId: text("header_message_id").notNull(),
    /** Inbound only: the email as it arrived, in the FILES bucket. */
    originalStorageKey: text("original_storage_key"),
    createdAt: text("created_at").notNull(),
  },
  (table) => [
    uniqueIndex("email_messages_header").on(table.workspaceId, table.headerMessageId),
    index("email_messages_ticket").on(table.ticketId, table.createdAt),
    index("email_messages_message").on(table.messageId),
  ],
);

/**
 * Mail kept instead of sent while no Postmark server token is set: local development
 * and tests (email/send.ts). Account email has no workspace.
 */
export const outbox = sqliteTable(
  "outbox",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id").references(() => workspaces.id, { onDelete: "cascade" }),
    fromAddress: text("from_address").notNull(),
    toAddress: text("to_address").notNull(),
    replyTo: text("reply_to"),
    subject: text("subject").notNull(),
    textBody: text("text_body").notNull(),
    htmlBody: text("html_body"),
    headers: text("headers", { mode: "json" }).$type<Record<string, string>>().notNull(),
    attachments: text("attachments", { mode: "json" }).$type<OutboxEmail["attachments"]>().notNull(),
    createdAt: text("created_at").notNull(),
  },
  (table) => [index("outbox_created").on(table.createdAt)],
);

// ---------- The AI teammate ----------

/** One call to the AI teammate's model, with the tokens it used. The cloud meters AI use from these rows. */
export const aiUsage = sqliteTable(
  "ai_usage",
  {
    id: text("id").primaryKey(),
    workspaceId: workspaceId(),
    feature: text("feature").$type<"draft_reply" | "widget_answer" | "first_answer">().notNull(),
    /** "openai", "anthropic", or a host's managed provider. */
    provider: text("provider").notNull(),
    model: text("model").notNull(),
    inputTokens: integer("input_tokens").notNull(),
    outputTokens: integer("output_tokens").notNull(),
    /** The model finished its answer: not cut off and not refused (AiCompletion.finished). */
    finished: integer("finished", { mode: "boolean" }).notNull(),
    createdAt: text("created_at").notNull(),
  },
  (table) => [index("ai_usage_workspace_created").on(table.workspaceId, table.createdAt)],
);

/**
 * What the AI teammate did with a new conversation it may reply to on its own: answered
 * it, or handed it to the team, and why. One per ticket, written in the same batch as the
 * reply, so a conversation is never answered twice.
 */
export const aiFirstAnswers = sqliteTable(
  "ai_first_answers",
  {
    ticketId: text("ticket_id")
      .primaryKey()
      .references(() => tickets.id, { onDelete: "cascade" }),
    workspaceId: workspaceId(),
    outcome: text("outcome").$type<"answered" | "handed_off">().notNull(),
    reason: text("reason").notNull(),
    createdAt: text("created_at").notNull(),
  },
  (table) => [index("ai_first_answers_workspace_created").on(table.workspaceId, table.createdAt)],
);

// ---------- Data export ----------

/** Where a data export's next file starts (domain/data-export-job.ts). */
export interface DataExportCursor {
  /** Which part of the workspace, by its place in EXPORT_PARTS. */
  partIndex: number;
  /** The last record already written: a conversation's number, or another record's rowid. */
  afterPosition: number;
  /** The number of the part's next file, for parts in several files. */
  fileNumber: number;
}

/**
 * Settings → Export data. Background jobs write the archive one file at a time into
 * R2, then put the files together; this row is the progress and, once it is ready,
 * the download. Deleted with the archive DATA_EXPORT_KEEP_DAYS after it finished.
 */
export const dataExports = sqliteTable(
  "data_exports",
  {
    id: text("id").primaryKey(),
    workspaceId: workspaceId(),
    status: text("status").$type<DataExportStatus>().notNull(),
    cursor: text("cursor", { mode: "json" }).$type<DataExportCursor>().notNull(),
    /** The archive's files written so far, in order. Emptied once they are put together. */
    files: text("files", { mode: "json" }).$type<ZipEntryRecord[]>().notNull(),
    conversationsTotal: integer("conversations_total").notNull(),
    conversationsDone: integer("conversations_done").notNull(),
    sizeBytes: integer("size_bytes"),
    error: text("error"),
    startedByName: text("started_by_name").notNull(),
    startedAt: text("started_at").notNull(),
    finishedAt: text("finished_at"),
    expiresAt: text("expires_at"),
  },
  (table) => [
    index("data_exports_workspace").on(table.workspaceId, table.startedAt),
    index("data_exports_expires")
      .on(table.expiresAt)
      .where(sql`expires_at IS NOT NULL`),
    uniqueIndex("data_exports_one_running")
      .on(table.workspaceId)
      .where(sql`status = 'running'`),
  ],
);

// ---------- Stores ----------

/**
 * A connected store's answer for one email: a short cache of the live lookup
 * (domain/stores.ts), not a copy of the store. Used for STORE_LOOKUP_FRESH_MINUTES,
 * kept for a day to show while the store can't be reached, then pruned.
 */
export const storeLookups = sqliteTable(
  "store_lookups",
  {
    id: text("id").primaryKey(),
    workspaceId: workspaceId(),
    connector: text("connector").$type<StoreConnectorId>().notNull(),
    /** Lower-case. */
    email: text("email").notNull(),
    snapshot: text("snapshot", { mode: "json" }).$type<StoreCustomerSnapshot>().notNull(),
    fetchedAt: text("fetched_at").notNull(),
  },
  (table) => [uniqueIndex("store_lookups_email").on(table.workspaceId, table.connector, table.email), index("store_lookups_fetched").on(table.fetchedAt)],
);
