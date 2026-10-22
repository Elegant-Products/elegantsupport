/**
 * The data shapes the API returns. The web app and (later) the Worker both
 * import from here, so the dashboard and the backend cannot drift apart.
 * Dates are ISO 8601 strings.
 */

export type Id = string;

// ---------- Workspace and people ----------

export interface Workspace {
  id: Id;
  name: string;
  helpCentreName: string;
  helpCentreUrl: string;
  defaultLanguage: string;
  timezone: string;
  /** The customer-facing colour for the help centre, portal and widget, as #rrggbb. */
  brandColor: string;
}

/** The roles every workspace has. Self-hosted installs have only these; the cloud edition adds custom roles. */
export type BuiltInRoleId = "owner" | "admin" | "agent";

/** What a person may do in the workspace. Everyone has exactly one role. */
export interface Role {
  id: Id;
  name: string;
  description: string;
  permissions: Permission[];
  /** Owner, Admin and Agent. They can't be edited or deleted. */
  builtIn: boolean;
  /** When it was moved to Trash; null while it isn't in Trash. */
  trashedAt: string | null;
}

export interface Agent {
  id: Id;
  name: string;
  email: string;
  roleId: Id;
  /** Invited agents have not accepted yet. */
  status: "active" | "invited";
  availability: AgentAvailability;
  avatarUrl: string | null;
  /** The teams this agent belongs to. Kept in step with each Team's memberIds. */
  teamIds: Id[];
  stats: AgentStats;
  /** When it was moved to Trash; null while it isn't in Trash. */
  trashedAt: string | null;
}

/** How an agent has been doing over the last 30 days. */
export interface AgentStats {
  /** Null until the agent has replied to a ticket or chat. */
  avgFirstResponseMinutes: number | null;
  chatsHandled: number;
}

/** A group of agents that tickets and chats can be routed to, like "Plugin support" or "Billing". */
export interface Team {
  id: Id;
  name: string;
  description: string;
  memberIds: Id[];
  /** When it was moved to Trash; null while it isn't in Trash. */
  trashedAt: string | null;
}

/**
 * What a role lets its people do. Owner, Admin and Agent each have a fixed
 * set; the cloud edition adds custom roles that pick their own.
 */
export type Permission = "manageBilling" | "manageTeam" | "manageSettings" | "editKnowledgeBase" | "viewReports" | "workTickets" | "deleteTickets";

/**
 * Whether an agent is taking live chats right now. Away agents aren't offered
 * new chats; when nobody is online, the widget takes a message instead.
 */
export type AgentAvailability = "online" | "away";

/** The dashboard's accent colour. Each agent picks one from a fixed palette. */
export type AccentTheme = "claret" | "red" | "orange" | "amber" | "green" | "teal" | "ocean" | "indigo" | "plum" | "pink" | "brown" | "graphite";

/** Light, dark, or whatever the operating system uses. */
export type ColorScheme = "light" | "dark" | "system";

/** Settings that belong to one agent, not the workspace. */
export interface AgentPreferences {
  accent: AccentTheme;
  scheme: ColorScheme;
  /**
   * Keyboard shortcuts the agent changed, as action id → combo ("mod+k", "shift+i").
   * Only overrides are stored; an action missing here uses its default.
   */
  shortcuts: Record<string, string>;
  /** The main sidebar shows as an icon rail instead of icons with labels. Phones always show the rail. */
  sidebarCollapsed: boolean;
}

/** Who a ticket is assigned to: a person, the AI teammate, or nobody. */
export type Assignee = { kind: "agent"; agentId: Id } | { kind: "ai" } | { kind: "none" };

// ---------- Mailboxes ----------

export interface Mailbox {
  id: Id;
  name: string;
  /** The address customers write to, e.g. support@acme.com. */
  supportAddress: string;
  /** Where the customer's provider forwards mail to us. */
  forwardingAddress: string;
  forwardingVerified: boolean;
  outboundStatus: "verified" | "pending" | "not_configured";
}

// ---------- Tickets and messages ----------

export type TicketStatus = "open" | "pending" | "closed";

export type TicketPriority = "low" | "normal" | "high" | "urgent";

export interface Tag {
  id: Id;
  name: string;
  color: TagColor;
  /** When it was moved to Trash; null while it isn't in Trash. */
  trashedAt: string | null;
}

export type TagColor = "claret" | "amber" | "green" | "blue" | "slate" | "violet";

export interface TicketSummary {
  id: Id;
  number: number;
  subject: string;
  status: TicketStatus;
  priority: TicketPriority;
  assignee: Assignee;
  mailboxId: Id;
  /** How the ticket arrived: an email, or the website widget's form or chat. */
  channel: TicketChannel;
  tagIds: Id[];
  customerId: Id;
  customerName: string;
  /** First line of the latest message. */
  preview: string;
  lastMessageAt: string;
  createdAt: string;
  unread: boolean;
  messageCount: number;
  /** The live side of a chat ticket. Null for email and widget-form tickets. */
  chat: LiveChat | null;
  /** When it was moved to Trash; null while it isn't in Trash. */
  trashedAt: string | null;
}

/** Where a live chat stands, and what the customer is doing. */
export interface LiveChat {
  /** Waiting for a person, a person has joined, or over. */
  status: "waiting" | "active" | "ended";
  /** The customer still has the chat open. */
  customerOnline: boolean;
  /** When the customer started waiting for a person. Null once someone joins. */
  waitingSince: string | null;
  /** The customer is writing a message right now. */
  customerTyping: boolean;
}

/** "event" is a line about the conversation itself, like "Sara Malik joined the chat" or "Reopened by Marco Rossi's reply". */
export type MessageKind = "customer" | "reply" | "note" | "event";

/**
 * What happened, for a message of kind "event". "reopened": a customer's reply reopened a closed ticket; authorName is the customer.
 * "assignedByRule": an automation rule assigned the ticket; authorName is the rule and eventDetail the assignee's first name.
 * "autoClosed": auto-close closed a ticket left in Pending; eventDetail is how many days it waited.
 */
export type ConversationEvent = "joined" | "ended" | "reopened" | "assignedByRule" | "autoClosed";

export interface Attachment {
  id: Id;
  fileName: string;
  sizeBytes: number;
  contentType: string;
  /** An image's size in pixels, so its thumbnail holds its space before it loads. Null for other files. */
  width: number | null;
  height: number | null;
}

export interface Message {
  id: Id;
  ticketId: Id;
  kind: MessageKind;
  /** Agent id for replies and notes; customer id for customer messages; "ai" for the AI teammate; a rule's id for what a rule did or sent; "automation" for auto-close and the out-of-hours reply. */
  authorId: Id;
  authorName: string;
  body: string;
  /** Set for kind "event", whose body is empty; authorName is who did it and may be empty. Null for every other kind. */
  event: ConversationEvent | null;
  /** The event's own words, like the assignee for "assignedByRule". Null when the event has none, and for every other kind. */
  eventDetail: string | null;
  createdAt: string;
  attachments: Attachment[];
}

export interface Ticket extends TicketSummary {
  messages: Message[];
}

/** "chats" holds open live chats: waiting ones first, longest wait first, then active ones. */
export type InboxView = "unassigned" | "chats" | "mine" | "ai" | "all" | "pending" | "closed";

export interface TicketFilter {
  view: InboxView;
  mailboxId?: Id;
  tagId?: Id;
  search?: string;
}

export interface InboxCounts {
  unassigned: number;
  chats: number;
  mine: number;
  ai: number;
  all: number;
  pending: number;
}

/** What a teammate is doing on a ticket right now. */
export type PresenceActivity = "viewing" | "replying";

/**
 * A teammate on a ticket right now, from the presence feed. The feed never
 * includes the signed-in agent. The Worker will keep it in a Durable Object
 * and push it over the same WebSocket as the live events.
 */
export interface TicketPresence {
  ticketId: Id;
  agentId: Id;
  agentName: string;
  activity: PresenceActivity;
}

/** Pushed to the dashboard as things happen. The Worker will send these over a WebSocket. */
export type LiveEvent =
  | { type: "ticket_changed"; ticketId: Id }
  | { type: "chat_arrived"; ticketId: Id; customerName: string }
  | { type: "notification_created"; notificationId: Id };

// ---------- Notifications ----------

/**
 * What a notification is about:
 * - "chat_started": a customer started a chat from the website widget.
 * - "customer_message": a customer wrote on a ticket or chat assigned to you.
 * - "ticket_assigned": a ticket was assigned to you.
 * - "mention": a teammate @mentioned you in an internal note.
 * - "ticket_reopened": a customer replied to a closed ticket assigned to you, which reopened it.
 */
export type NotificationKind = "chat_started" | "customer_message" | "ticket_assigned" | "mention" | "ticket_reopened";

/** Something the signed-in agent should know about, always about one ticket. Title and body are written by the server. */
export interface Notification {
  id: Id;
  kind: NotificationKind;
  ticketId: Id;
  title: string;
  body: string;
  createdAt: string;
  read: boolean;
}

export interface SavedReply {
  id: Id;
  name: string;
  body: string;
  usageCount: number;
  /** When it was moved to Trash; null while it isn't in Trash. */
  trashedAt: string | null;
}

// ---------- Search ----------

/** One result in the command palette. */
export interface SearchHit {
  id: Id;
  title: string;
  /** About 120 characters around the first match, with "…" where the text was cut. */
  excerpt?: string;
  subtitle?: string;
}

export interface TicketSearchHit extends SearchHit {
  number: number;
  status: TicketStatus;
}

/** A message that matched; choosing it opens its ticket. */
export interface MessageSearchHit extends SearchHit {
  ticketId: Id;
  ticketNumber: number;
  ticketStatus: TicketStatus;
}

/** Carries the body, so choosing it can copy or insert the reply. */
export interface SavedReplySearchHit extends SearchHit {
  body: string;
}

/** Everything that matched a search, newest first, at most five of each. */
export interface SearchResults {
  tickets: TicketSearchHit[];
  messages: MessageSearchHit[];
  customers: SearchHit[];
  articles: SearchHit[];
  savedReplies: SavedReplySearchHit[];
  agents: SearchHit[];
}

// ---------- Customers ----------

export interface Customer {
  id: Id;
  name: string;
  email: string;
  company: string | null;
  createdAt: string;
  ticketCount: number;
  lastSeenAt: string | null;
  /** Filled by a licence-lookup integration (FluentCart, EDD, Freemius, Stripe). */
  licence: CustomerLicence | null;
  /** When it was moved to Trash; null while it isn't in Trash. */
  trashedAt: string | null;
}

export interface CustomerLicence {
  source: "fluentcart" | "edd" | "freemius" | "stripe";
  product: string;
  plan: string;
  status: "active" | "expired" | "refunded";
  sites: number;
  renewsAt: string | null;
}

// ---------- Knowledge base ----------

export interface KbCategory {
  id: Id;
  name: string;
  description: string;
  articleCount: number;
}

export type ArticleStatus = "draft" | "published";

export interface KbArticle {
  id: Id;
  categoryId: Id;
  title: string;
  slug: string;
  /** Markdown. */
  body: string;
  status: ArticleStatus;
  updatedAt: string;
  views: number;
  authorName: string;
  /** When it was moved to Trash; null while it isn't in Trash. */
  trashedAt: string | null;
}

// ---------- Trash ----------

/**
 * Every kind of record that goes to Trash, and the shape listTrash returns
 * for it. "customRole" exists only in the cloud edition.
 */
export interface TrashRecords {
  conversation: TicketSummary;
  article: KbArticle;
  savedReply: SavedReply;
  customer: Customer;
  tag: Tag;
  team: Team;
  agent: Agent;
  customRole: Role;
  automationRule: AutomationRule;
}

export type TrashKind = keyof TrashRecords;

/** A record as listTrash returns it: in Trash, so its trashedAt is always set. */
export type InTrash<Item> = Item & { trashedAt: string };

// ---------- AI teammate ----------

export type AiProvider = "openai" | "anthropic";

export interface AiSettings {
  enabled: boolean;
  provider: AiProvider;
  /** Last four characters only; the key itself never comes back from the API. */
  keyHint: string | null;
  model: string;
  /** What the AI teammate may do on its own. */
  mode: "draft_only" | "resolve_simple";
  useKnowledgeBase: boolean;
  handoffMessage: string;
}

// ---------- API keys and MCP ----------

export interface ApiKey {
  id: Id;
  name: string;
  prefix: string;
  createdAt: string;
  lastUsedAt: string | null;
}

export interface McpConnection {
  id: Id;
  clientName: string;
  agentName: string;
  connectedAt: string;
  lastUsedAt: string | null;
}

// ---------- Cloud only (moves to the private repo with src/web/cloud) ----------

export type DataRegion = "us" | "eu";

export interface Billing {
  planName: string;
  pricePerMonth: number;
  status: "trialing" | "active" | "past_due";
  trialEndsAt: string | null;
  renewsAt: string | null;
  cardLast4: string | null;
  addOns: BillingAddOn[];
  invoices: Invoice[];
}

export interface BillingAddOn {
  id: "ai_teammate" | "advanced_reports";
  name: string;
  description: string;
  /** null while the add-on has no price yet. It cannot be bought until it does. */
  pricePerMonth: number | null;
  active: boolean;
}

export interface Invoice {
  id: Id;
  number: string;
  issuedAt: string;
  amount: number;
  status: "paid" | "open";
}

export type ImportSource = "helpscout" | "fluentsupport" | "freshdesk" | "zendesk";

export interface ImportJob {
  id: Id;
  source: ImportSource;
  status: "running" | "completed" | "failed";
  startedAt: string;
  ticketsImported: number;
  ticketsTotal: number;
  customersImported: number;
  articlesImported: number;
  error: string | null;
}

export interface Integration {
  id: "slack" | "github" | "stripe" | "fluentcart" | "edd" | "freemius";
  name: string;
  description: string;
  connected: boolean;
  connectedAccount: string | null;
}

export interface CustomDomain {
  hostname: string | null;
  status: "not_set" | "pending_dns" | "issuing_certificate" | "active";
  /** The CNAME target the customer points their hostname at. */
  cnameTarget: string;
}

export interface ReportSummary {
  rangeDays: number;
  ticketsCreated: number;
  ticketsResolved: number;
  medianFirstResponseMinutes: number;
  csatPercent: number;
  slaBreaches: number;
  aiResolutionRate: number;
  /** One point per day, oldest first. */
  dailyCreated: number[];
  dailyResolved: number[];
}

// ---------- Website widget ----------

/** How a ticket reached the inbox. */
export type TicketChannel = "email" | "widget" | "chat";

export type WidgetFieldRule = "required" | "optional" | "hidden";

export interface WidgetSettings {
  enabled: boolean;
  /** The key in the install snippet that ties the widget to this workspace. */
  embedKey: string;
  /** Sites allowed to show the widget, e.g. "lumenplugins.com". Empty means none yet. */
  allowedDomains: string[];
  position: "left" | "right";
  launcherLabel: string;
  welcomeMessage: string;
  /** Suggest help articles while the customer types. */
  articleSuggestions: boolean;
  /** Let the AI teammate answer before the contact form. Needs the AI teammate turned on. */
  aiAnswers: boolean;
  nameField: WidgetFieldRule;
  subjectField: WidgetFieldRule;
  attachments: boolean;
  /** Cloudflare Turnstile on the contact form. */
  spamProtection: boolean;
  /** Live chat in the widget. When nobody is online, chats become messages answered by email. */
  liveChat: boolean;
  /** The AI teammate answers a new chat first and brings in a person when needed. */
  aiFirstResponder: boolean;
  /** Ask for the customer's email before a chat starts. */
  chatEmail: Exclude<WidgetFieldRule, "hidden">;
}

// ---------- Business hours ----------

export type Weekday = "monday" | "tuesday" | "wednesday" | "thursday" | "friday" | "saturday" | "sunday";

/** Open from start to end on one day, as 24-hour "HH:MM" times in the business hours' timezone. End is after start. */
export interface TimeRange {
  start: string;
  end: string;
}

/** A day the team is closed, whatever its weekday, like Christmas Day. */
export interface Holiday {
  /** "YYYY-MM-DD" in the business hours' timezone. */
  date: string;
  name: string;
}

/** When the team answers. The "business hours" automation condition, the out-of-hours reply and the widget's "We're away" line all read it. */
export interface BusinessHours {
  /** An IANA timezone, like "Europe/London". */
  timezone: string;
  /** Each weekday's opening hours, earliest first, never overlapping. A day without any is closed. */
  days: Record<Weekday, TimeRange[]>;
  holidays: Holiday[];
  /** Sent as a reply when a customer writes in by email or the widget's form while the team is closed. */
  awayReply: { enabled: boolean; body: string };
}

// ---------- Automation rules ----------

/** What starts a rule. A customer's first message is "conversation_created"; every later one is "customer_replied". */
export type AutomationTrigger = "conversation_created" | "customer_replied" | "status_changed";

/** One thing a conversation has to match for a rule to act. A rule's conditions must all match. */
export type AutomationCondition =
  | { kind: "mailbox"; mailboxId: Id }
  | { kind: "channel"; channel: TicketChannel }
  | { kind: "tag"; tagId: Id }
  | { kind: "subjectContains"; text: string }
  /** The customer's email address ends in this domain, like "acme.com". */
  | { kind: "emailDomain"; domain: string }
  /** True: only while the team is open. False: only while it's closed. */
  | { kind: "businessHours"; open: boolean };

export type AutomationConditionKind = AutomationCondition["kind"];

/** Who an assign action gives the conversation to. A team means its members take turns (round-robin). */
export type AutomationAssignee = { kind: "agent"; agentId: Id } | { kind: "team"; teamId: Id };

/** One thing a rule does, in the order listed. Actions a rule takes never start other rules. */
export type AutomationAction =
  | { kind: "assign"; to: AutomationAssignee }
  | { kind: "addTag"; tagId: Id }
  | { kind: "setPriority"; priority: TicketPriority }
  | { kind: "setStatus"; status: TicketStatus }
  /** Sends the saved reply to the customer, as the workspace. */
  | { kind: "sendSavedReply"; savedReplyId: Id };

export type AutomationActionKind = AutomationAction["kind"];

/** "When <trigger> and <conditions>, do <actions>." Rules run top to bottom in the order the list returns them. */
export interface AutomationRule {
  id: Id;
  name: string;
  enabled: boolean;
  trigger: AutomationTrigger;
  conditions: AutomationCondition[];
  actions: AutomationAction[];
  /** Null until the rule first acts on a conversation. */
  lastRunAt: string | null;
  runCount: number;
  /** When it was moved to Trash; null while it isn't in Trash. */
  trashedAt: string | null;
}

// ---------- Auto-close ----------

/** Closes tickets left in Pending: no reply from anyone for `days` days. The thread then reads "Closed automatically after 7 days in Pending". */
export interface AutoCloseSettings {
  enabled: boolean;
  /** 1 to 365. */
  days: number;
}
