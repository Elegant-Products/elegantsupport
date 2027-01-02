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
  defaultLanguage: string;
  timezone: string;
  /** The customer-facing colour for the help centre, portal and widget, as #rrggbb. */
  brandColor: string;
  /** The logo on the help centre's and the widget's headers (PNG, JPG or WebP). Null shows the workspace's initials instead. */
  logoUrl: string | null;
}

/** The roles every workspace has. An extension can add roles of its own. */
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
  /** Null shows the agent's initials instead. */
  avatarUrl: string | null;
  /** Like "Support lead". Empty when not set. */
  jobTitle: string;
  /** The teams this agent belongs to. Kept in step with each Team's memberIds. */
  teamIds: Id[];
  stats: AgentStats;
  /** When it was moved to Trash; null while it isn't in Trash. */
  trashedAt: string | null;
}

/**
 * What signing in answers. The agent is null for a cloud account with no workspace left:
 * it's signed in, and the host's Create workspace page comes next.
 */
export interface SignInResult {
  agent: Agent | null;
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
 * Every permission a role can hold in the open app. An extension adds its own by
 * augmenting this interface (the value is unused), then registers each one: on the
 * dashboard with registerPermission (web/extensions.ts), and on the server with
 * registerPermission (worker/auth/permissions.ts) so roles keep it and checks see it.
 */
export interface RolePermissions {
  manageTeam: true;
  manageSettings: true;
  editKnowledgeBase: true;
  workTickets: true;
  deleteTickets: true;
  exportData: true;
  changeLicences: true;
}

/** What a role lets its people do. Owner, Admin and Agent each have a fixed set; custom roles pick their own. */
export type Permission = keyof RolePermissions;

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
  /** Which notifications reach the agent, and how. */
  notifications: NotificationPreferences;
}

/** Who a ticket is assigned to: a person, the AI teammate, or nobody. */
export type Assignee = { kind: "agent"; agentId: Id } | { kind: "ai" } | { kind: "none" };

// ---------- Profile ----------

/**
 * The signed-in agent's own details, from Settings → You → Profile. The
 * name, email and photo are the same ones the team sees on their Agent.
 */
export interface Profile {
  name: string;
  /** Changing it waits for a confirmation from the new address; see pendingEmail. */
  email: string;
  /** A new address the agent asked to change to, until they open the confirmation link sent to it. Null when no change is waiting. */
  pendingEmail: string | null;
  /** Like "Support lead". Empty when not set. */
  jobTitle: string;
  /** Null shows the agent's initials instead. */
  avatarUrl: string | null;
  /**
   * Markdown, with variables like {agent.name} (see shared/signature.ts).
   * Added under the agent's email replies, never to live chat or notes. Empty means none.
   */
  signature: string;
}

// ---------- Mailboxes ----------

export interface Mailbox {
  id: Id;
  name: string;
  /** The address customers write to, e.g. support@acme.com. */
  supportAddress: string;
  /** Where the customer's provider forwards mail to us. */
  forwardingAddress: string;
  forwardingVerified: boolean;
  /**
   * Whether someone opened the confirmation link emailed to the support address. Until
   * then replies don't go out from it, but from the install's own address.
   */
  supportAddressConfirmed: boolean;
  outboundStatus: "verified" | "pending" | "not_configured";
}

// ---------- Receiving and sending email ----------

/**
 * Where the mailboxes' inbound addresses live. A self-hosted install receives on
 * its own domain through Cloudflare Email Routing, which its owner sets up;
 * `managed` means the host has set it up already, so there is nothing to do.
 */
export interface InboundEmailSetup {
  domain: string;
  managed: boolean;
}

/** One DNS record the support address's domain needs before replies can be sent from it. */
export interface SenderDnsRecord {
  /** "dkim" signs the mail; "returnPath" takes the bounces. */
  purpose: "dkim" | "returnPath";
  type: "TXT" | "CNAME";
  host: string;
  value: string;
  verified: boolean;
}

/** The support address's domain at the email provider, with the records to add at its DNS host. */
export interface SenderDomain {
  domain: string;
  records: SenderDnsRecord[];
}

/** An email the server kept instead of sending, because no email provider is set up (local development). */
export interface OutboxEmail {
  id: Id;
  from: string;
  to: string;
  replyTo: string | null;
  subject: string;
  text: string;
  html: string | null;
  headers: Record<string, string>;
  attachments: { fileName: string; contentType: string; sizeBytes: number }[];
  createdAt: string;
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

/** Another ticket, by its id and the number people know it by. */
export interface TicketRef {
  id: Id;
  number: number;
}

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
  /** While set, the ticket waits in the Snoozed view; at this time it returns to Open. A customer reply wakes it sooner. */
  snoozedUntil: string | null;
  /** Set once this ticket was merged into another: its messages moved there and it closed. */
  mergedInto: TicketRef | null;
  /** When it was moved to Trash; null while it isn't in Trash. */
  trashedAt: string | null;
  /**
   * Whether the customer has shown the address is theirs: the ticket came by email from it, or
   * the widget's visitor typed the code sent to it. An address typed into a chat or form proves
   * nothing, and neither does an email's Reply-To, where website forms put it.
   */
  customerEmailConfirmed: boolean;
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
 * What happened, for a message of kind "event".
 * - "reopened": a customer's reply reopened a closed ticket; authorName is the customer.
 * - "mergedInto": this ticket was merged into eventTicket. "mergedFrom": eventTicket was merged into this one.
 * - "snoozeEnded": the snooze ran out, or the customer replied; authorName is empty.
 * - "rated": the customer rated the conversation; authorName is the customer and the message's rating holds the score and comment.
 * - "assignedByRule": an automation rule assigned the ticket; authorName is the rule and eventDetail the assignee's first name.
 * - "autoClosed": auto-close closed a ticket left in Pending; eventDetail is how many days it waited.
 * - "licenceKeyCopied": authorName copied a store licence's key; eventDetail is a LicenceEventDetail as JSON (shared/licence-events.ts).
 * - "licenceSiteRemoved", "licenceExtended", "licenceKeyReplaced": authorName changed a store licence; eventDetail is the same.
 */
export type ConversationEvent =
  | "joined"
  | "ended"
  | "reopened"
  | "mergedInto"
  | "mergedFrom"
  | "snoozeEnded"
  | "rated"
  | "assignedByRule"
  | "autoClosed"
  | "licenceKeyCopied"
  | "licenceSiteRemoved"
  | "licenceExtended"
  | "licenceKeyReplaced";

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
  /** Agent id for replies and notes; customer id for customer messages; "ai" for the AI teammate; a rule's id for what a rule did or sent; "automation" for auto-close and the out-of-hours reply; "import" for a reply or note copied from another helpdesk whose author isn't one of the workspace's people. */
  authorId: Id;
  authorName: string;
  body: string;
  /** Set for kind "event", whose body is empty; authorName is who did it and may be empty. Null for every other kind. */
  event: ConversationEvent | null;
  /** The other ticket of a merge event. Null for every other message. */
  eventTicket: TicketRef | null;
  /** The event's own words, like the assignee for "assignedByRule". Null when the event has none, and for every other kind. */
  eventDetail: string | null;
  createdAt: string;
  attachments: Attachment[];
  /** Set for an event "rated"; null for every other message. */
  rating: SatisfactionRating | null;
  /** The agent's email signature as it went out under this reply, as Markdown with its variables filled in. Null for everything else. */
  signature: string | null;
  /** Whether an email reply reached the customer. Null for everything that doesn't go by email, and for a reply not sent yet. */
  delivery: MessageDelivery | null;
  /** The address a customer's email came from when it isn't the ticket customer's own (someone else on the thread, a forged sender, or a website form that names the customer in Reply-To). Null otherwise. */
  sentBy: string | null;
  /** A customer's email whose original is kept, so it can be read as it was sent (readOriginalEmail). */
  hasOriginalEmail: boolean;
}

/** A customer's email as it was sent, quoted conversation and signature included. */
export interface OriginalEmail {
  /** The sender's own HTML, not safe to show as it is (web/lib/original-email.ts). Null when the email is only text. */
  html: string | null;
  /** The plain-text part; empty when it has none. */
  text: string;
}

/** "failed": Postmark refused the email, sending it ran out of tries, or it bounced or was reported as spam. The problem is the provider's own words. */
export type MessageDelivery = { status: "sent" } | { status: "failed"; problem: string };

export interface Ticket extends TicketSummary {
  messages: Message[];
}

/** What the composer holds before it's sent. Files aren't part of it: they stay in the open dashboard. */
export interface ReplyDraftInput {
  kind: "reply" | "note";
  /** Markdown. An empty body means there is no draft. */
  body: string;
}

/** A teammate's unsent reply or note on a ticket. Only they see it. */
export interface ReplyDraft extends ReplyDraftInput {
  updatedAt: string;
}

/** "chats" holds open live chats: waiting ones first, longest wait first, then active ones. */
/** Every view but Snoozed leaves snoozed tickets out. */
export type InboxView = "unassigned" | "chats" | "mine" | "ai" | "all" | "pending" | "snoozed" | "closed";

export interface TicketFilter {
  view: InboxView;
  mailboxId?: Id;
  tagId?: Id;
  search?: string;
}

/** The properties updateTicket changes; any left out stay as they are. */
export interface TicketPatch {
  status?: TicketStatus;
  priority?: TicketPriority;
  assignee?: Assignee;
  tagIds?: Id[];
  /** A time in the future snoozes the ticket until then; null brings it back now. */
  snoozedUntil?: string | null;
  /** Read only when the change closes the ticket: false closes it without emailing the customer to rate the conversation. Left out, they are asked. */
  askForRating?: boolean;
}

/**
 * One change to many tickets, from the ticket list's bulk actions. "removeTag"
 * and "restore" are how Undo takes back "addTag" and "trash".
 */
export type BulkTicketChange =
  | { kind: "assign"; assignee: Assignee }
  | { kind: "status"; status: TicketStatus; askForRating?: boolean }
  | { kind: "priority"; priority: TicketPriority }
  | { kind: "addTag"; tagId: Id }
  | { kind: "removeTag"; tagId: Id }
  | { kind: "trash" }
  | { kind: "restore" };

/** What a reply does to its ticket besides being sent: Send and close closes it, End chat ends its live chat. */
export type ReplyFinish = "closeTicket" | "endChat";

export interface NewMessageInput {
  kind: "reply" | "note";
  body: string;
  attachmentIds: Id[];
  /** Saved together with the reply, so one never happens without the other. A note ignores it. */
  finish?: ReplyFinish;
  /** For "closeTicket", as in TicketPatch. */
  askForRating?: boolean;
}

/** Who a new conversation goes to: an existing customer, or an email address that becomes a new customer. */
export type ConversationRecipient = { kind: "customer"; customerId: Id } | { kind: "email"; email: string };

export interface NewConversationInput {
  to: ConversationRecipient;
  mailboxId: Id;
  subject: string;
  body: string;
  attachmentIds: Id[];
  /** The ticket's status once the email is sent. */
  status: TicketStatus;
  assignee: Assignee;
  tagIds: Id[];
}

export interface InboxCounts {
  unassigned: number;
  chats: number;
  mine: number;
  ai: number;
  all: number;
  pending: number;
  snoozed: number;
  /** False until the workspace's first conversation, even one now closed or in Trash. A brand-new inbox then says how to get one. */
  hasConversations: boolean;
}

// Bulk changes from the ticket list
/** What a bulk change did: the tickets it changed, and the ones it couldn't, each with why. */
export interface BulkTicketResult {
  /** The changed tickets, as they are now. */
  updated: TicketSummary[];
  failed: BulkTicketFailure[];
}

export interface BulkTicketFailure {
  ticketId: Id;
  /** A sentence the dashboard shows as-is, like "It was merged into #1040." */
  reason: string;
}

/** One of the signed-in person's workspaces, and how many tickets there they have to read (countUnreadForAgent). */
export interface WorkspaceUnread {
  workspaceId: Id;
  unread: number;
}

/** What a teammate is doing on a ticket right now. */
export type PresenceActivity = "viewing" | "replying";

/**
 * A teammate on a ticket right now, from the presence feed. The feed never
 * includes the signed-in agent. The Worker keeps it in the workspace's Durable
 * Object and pushes it over the same event stream as the live events.
 */
export interface TicketPresence {
  ticketId: Id;
  agentId: Id;
  agentName: string;
  activity: PresenceActivity;
}

/** Pushed to the dashboard as things happen, over the Worker's event stream (Server-Sent Events). */
export type LiveEvent =
  | { type: "ticket_changed"; ticketId: Id }
  /** An app connected over MCP saved or cleared your draft on a ticket. Sent only to the teammate whose draft it is. */
  | { type: "reply_draft_changed"; ticketId: Id }
  /** The customer started or stopped typing in a live chat. It carries the answer, so nothing is fetched again. */
  | { type: "customer_typing"; ticketId: Id; typing: boolean }
  | { type: "chat_arrived"; ticketId: Id; customerName: string }
  | { type: "notification_created"; notification: Notification; delivery: NotificationDelivery }
  /** The same, from another workspace the person belongs to. Its ticket opens at /tickets/:ticketId, which moves them there. */
  | { type: "notification_elsewhere"; workspaceName: string; notification: Notification; delivery: NotificationDelivery }
  /** A list other than the tickets changed: tags, saved replies, or what is in Trash. */
  | { type: "records_changed"; records: LiveRecords }
  /** The connection was down longer than the server keeps events, so some were missed: fetch everything again. */
  | { type: "resync" };

/** Lists a "records_changed" live event can refresh. */
export type LiveRecords = "tags" | "savedReplies" | "trash";

// ---------- Notifications ----------

/**
 * What a notification is about:
 * - "chat_started": a customer started a chat from the website widget.
 * - "customer_message": a customer wrote on a ticket or chat assigned to you, or on a chat nobody has taken.
 * - "ticket_assigned": a ticket was assigned to you.
 * - "mention": a teammate @mentioned you in an internal note.
 * - "ticket_reopened": a customer replied to a closed ticket assigned to you, or a closed chat nobody has taken, which reopened it.
 * - "snooze_ended": a ticket assigned to you came back from Snoozed.
 * - "rating_bad": a customer rated a conversation assigned to you as Bad.
 */
export type NotificationKind = "chat_started" | "customer_message" | "ticket_assigned" | "mention" | "ticket_reopened" | "snooze_ended" | "rating_bad";

/** Where a notification can reach the agent: the bell, their inbox, or a push notification on each device they turned push on for. */
export type NotificationChannel = "inApp" | "email" | "push";

/** Which channels one kind of notification uses. */
export type NotificationChannels = Record<NotificationChannel, boolean>;

/** Settings → You → Notifications. */
export interface NotificationPreferences {
  /**
   * The channels for each kind the agent has changed. A kind missing here
   * uses defaultChannelsFor (shared/notification-preferences.ts),
   * so a kind added later starts with the defaults.
   */
  kinds: Partial<Record<NotificationKind, NotificationChannels>>;
  /** Play a sound when a notification arrives while the dashboard is open. */
  sound: boolean;
  /** Sounds and push notifications only while the agent is Online. */
  onlyWhenOnline: boolean;
}

/** How a new notification reaches the signed-in agent right now, worked out by the server from their preferences and availability. */
export interface NotificationDelivery {
  /** It was added to the bell's list. */
  inApp: boolean;
  /** Sent as a push notification to the agent's devices. The server sends it; the dashboard shows it only in the desktop app, which gets no push. */
  push: boolean;
  /** Play the notification sound. */
  sound: boolean;
}

/** A device the signed-in agent turned push notifications on for. */
export interface PushDevice {
  id: Id;
  /** Which browser and system, like "Chrome on macOS", or "iPhone app". */
  label: string;
  /** The device's push address: the dashboard compares it with its own to show "This device". */
  endpoint: string;
  createdAt: string;
  lastUsedAt: string;
}

/** What a browser or the mobile app sends to turn push on for itself. */
export interface PushDeviceInput {
  /** A browser's push address, or the mobile app's Expo push token. */
  endpoint: string;
  /** The browser's keys, which its messages are encrypted to. Null for the mobile app. */
  p256dh: string | null;
  auth: string | null;
  label: string;
}

/** A test notification for one of the agent's own devices, worded by the dashboard in the agent's language. */
export interface PushTestMessage {
  title: string;
  body: string;
}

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

// ---------- Satisfaction ratings ----------

/**
 * How a customer rated a conversation. Three choices rather than a 1–5
 * scale: one tap answers it straight from the email, and every choice means
 * the same to everyone, where a 3 out of 5 doesn't.
 */
export type SatisfactionScore = "good" | "okay" | "bad";

export interface SatisfactionRating {
  score: SatisfactionScore;
  /** What the customer wrote with the rating; empty when they wrote nothing. */
  comment: string;
}

/** One of a customer's ratings with the conversation it is about, for their page. */
export interface CustomerRating extends SatisfactionRating {
  ticketId: Id;
  ticketNumber: number;
  ticketSubject: string;
  ticketStatus: TicketStatus;
  /** So the rating's link opens a snoozed ticket in Snoozed. */
  ticketSnoozedUntil: string | null;
  ratedAt: string;
}

/**
 * Asking customers to rate their conversations. A closed ticket's customer is
 * emailed the question; a customer who ends a live chat sees it in the widget
 * straight away. Each conversation is rated once.
 */
export interface SatisfactionSettings {
  enabled: boolean;
  /** The question customers see, like "How would you rate the help you received?". */
  question: string;
  /** After picking a rating, the customer can add a comment. */
  askForComment: boolean;
  /** How long after a ticket is closed the email goes out: one of SATISFACTION_DELAY_HOURS. 0 sends it straight away. */
  delayHours: number;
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
  /** Same as TicketSummary.snoozedUntil, so the hit opens in the Snoozed view while it is snoozed. */
  snoozedUntil: string | null;
}

/** A message that matched; choosing it opens its ticket. */
export interface MessageSearchHit extends SearchHit {
  ticketId: Id;
  ticketNumber: number;
  ticketStatus: TicketStatus;
  /** The ticket's snoozedUntil, so the hit opens in the Snoozed view while it is snoozed. */
  ticketSnoozedUntil: string | null;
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
  /** When it was moved to Trash; null while it isn't in Trash. */
  trashedAt: string | null;
}

/**
 * A customer as Trash lists them. Deleting a customer for good deletes every
 * conversation they have, so the confirmation says how many.
 */
export interface TrashedCustomer extends Customer {
  /** All their conversations, those in Trash included. */
  conversationCount: number;
}

// ---------- Stores: a customer's purchases ----------

/**
 * The stores a workspace can connect, so a customer's orders, subscriptions and
 * licences show beside their tickets. Each is looked up live when a ticket opens
 * (worker/stores/), never copied into the helpdesk. FluentCart is the first;
 * SureCart, Easy Digital Downloads and WooCommerce come through the same shape.
 */
export type StoreConnectorId = "fluentcart";

/** Why a store couldn't be read. The dashboard says each in its own words. */
export type StoreProblem =
  /** No answer in time, the address doesn't answer, or it redirects elsewhere. */
  | "unreachable"
  /** The store refused the username or password. */
  | "wrongPassword"
  /** The store's user isn't allowed to read customers, orders or subscriptions. */
  | "missingPermission"
  /** The address answers, but the store's plugin isn't there. */
  | "notInstalled"
  /** The store answered with an error or with something we can't read. */
  | "unexpectedAnswer";

/** Why a store's licences weren't read: the store has no licensing (FluentCart without Pro), or its user may not read them. */
export type StoreLicencesUnavailable = "notSupported" | "missingPermission";

/**
 * Amounts are whole numbers in the currency's smallest unit (cents), as stores keep them.
 * Statuses are the store's own words ("active", "completed", "paid"…).
 */
export interface StoreLicence {
  id: string;
  product: string;
  /** The variation or plan, like "Business"; null when the store doesn't say. */
  plan: string | null;
  status: string;
  /** Null for a licence that never expires. */
  expiresAt: string | null;
  sitesUsed: number;
  /** Null for unlimited sites. */
  siteLimit: number | null;
  /** The key's last four characters. The full key is only sent when an agent copies it from a ticket. */
  keyEnding: string;
}

/** A site a licence is active on. */
export interface StoreLicenceSite {
  /** The store's id for this licence being active on this site. */
  id: string;
  address: string;
  /** A development site, which the store doesn't count towards the limit. */
  isLocal: boolean;
}

/** One licence of a ticket's customer, in one connected store. */
export interface TicketLicenceRef {
  ticketId: Id;
  connector: StoreConnectorId;
  licenceId: string;
}

/** What Copy key answers. */
export interface StoreLicenceKey {
  key: string;
}

export interface StoreSubscription {
  id: string;
  product: string;
  status: string;
  /** What each renewal charges, in the snapshot's currency. */
  amount: number;
  /** The store's word for how often it bills, like "monthly" or "yearly". */
  interval: string;
  nextBillingAt: string | null;
}

export interface StoreOrder {
  id: string;
  invoiceNumber: string;
  createdAt: string | null;
  total: number;
  currency: string | null;
  status: string;
  paymentStatus: string;
}

/** What one store knows about one email address, as it was when it was read. */
export interface StoreCustomerSnapshot {
  /** False when the store has no customer with this email; everything below is then empty. */
  found: boolean;
  /** The store's id for the customer; "" when it has none with this email. */
  customerId: string;
  /** Where the store's admin pages are, which isn't always the store's own address. */
  adminUrl: string;
  /** What they have spent in all, in `currency`. */
  lifetimeValue: number;
  purchaseCount: number;
  /** The currency of their newest order, which the totals and subscriptions are shown in; null without orders. */
  currency: string | null;
  licences: StoreLicence[];
  /** Null when the licences could be read. */
  licencesUnavailable: StoreLicencesUnavailable | null;
  subscriptions: StoreSubscription[];
  /** The newest orders first, at most ten. */
  orders: StoreOrder[];
}

/** One connected store's answer for a customer: GET /api/customers/:customerId/purchases returns one per store. */
export interface StorePurchases {
  connector: StoreConnectorId;
  /** The store's host name, like "elegantproducts.ai". */
  storeName: string;
  storeUrl: string;
  /** The workspace lets its team change licences in this store. */
  licenceActions: boolean;
  /** Null when the store couldn't be read and nothing was read before. */
  snapshot: StoreCustomerSnapshot | null;
  /** When the snapshot was read from the store. */
  fetchedAt: string | null;
  /** Why the last read failed; the snapshot, when there is one, is then an older copy. */
  problem: StoreProblem | null;
}

/** Settings → FluentCart. The application password is never sent back: `connected` says one is saved. */
export interface FluentCartSettings {
  connected: boolean;
  /** "" until connected. */
  storeUrl: string;
  username: string;
  /** People whose role has changeLicences may change licences in the store. Off until someone turns it on. */
  licenceActions: boolean;
}

export interface FluentCartSettingsInput {
  storeUrl: string;
  username: string;
  /** Required when connecting, and when the address or username changes; left out, the saved one stays. */
  applicationPassword?: string;
}

/** Why a store's approval can't start. "differentAddress": WordPress gives its own address as another one, or one without https. */
export type FluentCartApprovalProblem = "unreachable" | "notInstalled" | "passwordsOff" | "differentAddress";

/** Where a store's owner approves the connection: WordPress's own Authorize Application screen, or why there is none. */
export type FluentCartApproval = { approvalUrl: string; problem: null } | { approvalUrl: null; problem: FluentCartApprovalProblem };

/** What Test connection found. `problem` null means the store answered and the user may read what the card shows. */
export interface StoreConnectionTest {
  problem: StoreProblem | null;
  licencesUnavailable: StoreLicencesUnavailable | null;
}

// ---------- Knowledge base ----------

export interface KbCategory {
  id: Id;
  name: string;
  /** Its address on the help centre: /collections/<slug>. */
  slug: string;
  description: string;
  /** The picture on its card on the help centre. */
  icon: KbCategoryIcon;
  articleCount: number;
}

/** What New category saves. The slug follows the name, and a new category starts private on the help centre. */
export interface KbCategoryInput {
  name: string;
  description: string;
  icon: KbCategoryIcon;
}

/** The icons a category can show on the help centre. */
export type KbCategoryIcon = "rocket" | "key" | "form" | "cart" | "plug" | "flask" | "book";

export type ArticleStatus = "draft" | "published";

export interface KbArticle {
  id: Id;
  categoryId: Id;
  title: string;
  slug: string;
  /** Markdown. */
  body: string;
  status: ArticleStatus;
  /** Its place in its category, lowest first. The help centre and the widget follow it. */
  position: number;
  updatedAt: string;
  views: number;
  /** What readers answered to "Was this helpful?" on the help centre. */
  helpfulVotes: HelpfulVotes;
  authorName: string;
  /** When it was moved to Trash; null while it isn't in Trash. */
  trashedAt: string | null;
}

/** How many readers answered Yes and No to "Was this helpful?". */
export interface HelpfulVotes {
  helpful: number;
  notHelpful: number;
}

/** What the article editor saves: a new article, or `id`'s changes. The slug follows the title. */
export interface KbArticleInput {
  id?: Id;
  categoryId: Id;
  title: string;
  body: string;
  status: KbArticle["status"];
}

// ---------- Help centre ----------

/** The public help centre's settings: Settings → Help centre. */
export interface HelpCentreSettings {
  /** When off, customers see a "not available" page instead of the help centre. */
  enabled: boolean;
  /** The name at the top of every help-centre page and in the widget's header, e.g. "Elegant Products Help Centre". */
  title: string;
  /** The line under the search box on the help centre's home page. */
  intro: string;
  /** The knowledge base categories customers can see. The help centre calls them collections. */
  publicCategoryIds: Id[];
  /** Shows "Contact us", which opens the widget's contact form. */
  contactUs: boolean;
  /**
   * Where customers reach the help centre. Not editable in these settings:
   * the install serves it at its own /help, unless an extension sets up a
   * custom domain for it.
   */
  url: string;
}

/** Settings → Help centre saves everything but the address, which the install (or an extension's custom domain) decides. */
export type HelpCentreSettingsInput = Omit<HelpCentreSettings, "url">;

/** Settings → Help centre → Preview: the help centre, even while it's off, for this browser only. */
export interface HelpCentrePreview {
  /** The help centre's address with a short-lived preview token, like https://support.example.com/help?preview=… */
  url: string;
}

/**
 * What the public help centre shows. It comes from a public endpoint, so it
 * only ever holds published articles in public collections: drafts, articles
 * in Trash and private categories never reach it.
 */
export interface HelpCentreSite {
  enabled: boolean;
  title: string;
  intro: string;
  contactUs: boolean;
  /** The help centre's own address, for canonical links. */
  url: string;
  workspaceName: string;
  /** The workspace's brand colour, as #rrggbb. */
  brandColor: string;
  /** The workspace's logo; null shows its initials. */
  logoUrl: string | null;
  /** Public collections with at least one published article, in the knowledge base's order. */
  collections: HelpCentreCollection[];
}

/** A public knowledge base category, as customers see it. */
export interface HelpCentreCollection {
  id: Id;
  slug: string;
  name: string;
  description: string;
  icon: KbCategoryIcon;
  /** Published articles only. */
  articleCount: number;
}

export interface HelpCentreArticleSummary {
  id: Id;
  slug: string;
  title: string;
  /** A sentence or two of the article as plain text. In search results, the part around the first match. */
  excerpt: string;
  updatedAt: string;
  collectionSlug: string;
  collectionName: string;
}

export interface HelpCentreArticle extends HelpCentreArticleSummary {
  /** Markdown. */
  body: string;
  /** Up to three other articles from the same collection, in its order. */
  related: HelpCentreArticleSummary[];
}

/** One collection in the help centre's side menu, with links to its articles. */
export interface HelpCentreMenuCollection {
  slug: string;
  name: string;
  /** In the collection's order. */
  articles: { slug: string; title: string }[];
}

export interface HelpCentreCollectionPage {
  collection: HelpCentreCollection;
  /** In the collection's order. */
  articles: HelpCentreArticleSummary[];
}

// ---------- Trash ----------

/**
 * Every kind of record that goes to Trash, and the shape listTrash returns
 * for it. An extension adds its own kinds by augmenting this interface.
 */
export interface TrashRecords {
  conversation: TicketSummary;
  article: KbArticle;
  savedReply: SavedReply;
  customer: TrashedCustomer;
  tag: Tag;
  team: Team;
  agent: Agent;
  webhookEndpoint: WebhookEndpoint;
  automationRule: AutomationRule;
}

export type TrashKind = keyof TrashRecords;

/**
 * What one "Restore all" call did. Each call restores a bounded number of records, so
 * the client calls again while `remaining` is above zero.
 */
export interface RestoreAllResult {
  remaining: number;
}

/** A record as listTrash returns it: in Trash, so its trashedAt is always set. */
export type InTrash<Item> = Item & { trashedAt: string };

// ---------- Account: password reset and invites ----------

/** A password reset link from the email. It works once, for an hour. */
export type PasswordResetLink = { status: "valid"; email: string } | { status: "expired" };

/** "pending" can still be accepted; "accepted" has been used. */
export type InviteStatus = "pending" | "expired" | "accepted";

/** An invite to join a workspace, as its link shows it before anyone signs in. */
export interface Invite {
  workspaceName: string;
  inviterName: string;
  email: string;
  status: InviteStatus;
  /** The email already has an account, so the person signs in to join instead of creating one. */
  hasAccount: boolean;
}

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
  /** Calls to the model allowed in any 24 hours. Past it, drafts fail with a message, the widget offers the contact form, and new conversations go to the team. */
  dailyCallLimit: number;
  /** True when this server runs a model of its own, so the AI teammate works without a key (extensions.ts). Not saved: the server decides. */
  hostProvidesModel: boolean;
}

export interface AiSettingsInput extends Omit<AiSettings, "keyHint" | "hostProvidesModel"> {
  /** Only sent when the agent pastes a new key. */
  apiKey?: string;
  /** True deletes the saved key, as when a workspace switches to a host's own model (Settings → AI teammate). */
  removeApiKey: boolean;
}

/** A reply the AI teammate drafted for the composer. The agent edits and sends it. */
export interface AiDraft {
  draft: string;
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

/**
 * An app asking to connect, as the connect page shows it (/connect, reached from the
 * app's sign-in). Everything here is what the server checked; the request itself stays
 * on the server, and Allow or Cancel send back only the handle.
 */
export interface McpConsentRequest {
  /** Works once, for ten minutes, in this browser. */
  handle: string;
  /** The name the app gave itself. Anyone can register an app called "Claude", so it isn't proof. */
  clientName: string;
  /** For an app that publishes who it is at an https address (claude.ai does): that domain. Null when the app registered itself. */
  clientDomain: string | null;
  /** Where the app is sent back to after Allow, so where its access goes. */
  redirectHost: string;
  /** The redirect goes to an app on this computer (like Claude Code or Codex). */
  redirectIsLoopback: boolean;
  /** The person's workspaces, for them to choose which the app may reach. */
  workspaces: McpConsentWorkspace[];
}

export interface McpConsentWorkspace {
  id: Id;
  name: string;
  /** The person's role there, which the app acts with. */
  role: Role;
  /** Ticked when the page opens: the workspace they're in now, and any the app already reaches. */
  selected: boolean;
}

/** Where the browser goes after Allow or Cancel: back to the app. */
export interface McpConsentDecision {
  redirectTo: string;
}

// ---------- Connecting a WordPress site ----------

/** What /connect-site shows: the site asking to show the chat widget, and the workspaces whose settings the person manages. */
export interface SiteConnectionRequest {
  /** The site's hostname, like "example.com": the host the browser returns to. */
  site: string;
  workspaces: SiteConnectionWorkspace[];
}

export interface SiteConnectionWorkspace {
  id: Id;
  name: string;
  /** The one the dashboard is in now, so it starts chosen. */
  isCurrent: boolean;
  /** Off, the site is still allowed but shows nothing until someone turns the widget on. */
  widgetEnabled: boolean;
}

/** Where the browser goes after Allow: back to WordPress, with the widget's public key. */
export interface SiteConnectionDecision {
  redirectTo: string;
}

/**
 * What /connect-store finds out about the workspace a website's chat widget belongs to:
 * - "opened": the person manages its settings, and their session is in it now.
 * - "noPermission": they're in it, with a role that can't manage settings.
 * - "removed": they were in it, and are in its Trash now.
 * - "unknown": anything else. The widget's key is public, so this names nobody.
 */
export type SiteWorkspaceAccess = "opened" | "noPermission" | "removed" | "unknown";

export interface SiteWorkspace {
  access: SiteWorkspaceAccess;
  /** Empty when unknown. */
  workspaceName: string;
  /** Who to ask when they can't go on; empty when opened or unknown. */
  ownerNames: string[];
  /** The session was in another workspace, or in none, until now. */
  switched: boolean;
}

// ---------- Webhooks ----------

/** Something that happened in the helpdesk, sent to every endpoint that subscribes to it. The list in order is WEBHOOK_EVENTS (shared/webhooks.ts). */
export type WebhookEvent =
  | "conversation.created"
  | "conversation.customer_replied"
  | "conversation.agent_replied"
  | "conversation.status_changed"
  | "conversation.assigned"
  | "conversation.tag_added"
  | "conversation.rated"
  | "customer.created";

/** How one delivery went. `responseCode` is null when the endpoint didn't answer in time. */
export interface WebhookDeliveryResult {
  at: string;
  succeeded: boolean;
  responseCode: number | null;
}

/** A URL that receives the workspace's events, signed with its own secret. */
export interface WebhookEndpoint {
  id: Id;
  /** Always https. */
  url: string;
  events: WebhookEvent[];
  /** A disabled endpoint keeps its settings but is sent nothing. */
  enabled: boolean;
  /** The secret's last four characters; the secret itself is shown once, when it is created or rolled. */
  secretHint: string;
  createdAt: string;
  lastDelivery: WebhookDeliveryResult | null;
  /** When it was moved to Trash; null while it isn't in Trash. */
  trashedAt: string | null;
}

/** "event" is a real event; "test" came from Send test event; "resend" repeats an earlier delivery. */
export type WebhookDeliveryTrigger = "event" | "test" | "resend";

/** One request sent to an endpoint, and what came back. */
export interface WebhookDelivery extends WebhookDeliveryResult {
  id: Id;
  endpointId: Id;
  event: WebhookEvent;
  trigger: WebhookDeliveryTrigger;
  durationMs: number;
  /** The JSON that was sent. */
  requestBody: string;
  /** What the endpoint answered, as text; empty when it didn't answer. */
  responseBody: string;
}

// ---------- Website widget ----------

/** How a ticket reached the inbox. */
export type TicketChannel = "email" | "widget" | "chat";

/** The open widget's layout: Home, Messages and Help tabs along the bottom, or everything on one short screen. */
export type WidgetLayout = "tabs" | "simple";

export type WidgetFieldRule = "required" | "optional" | "hidden";

export interface WidgetSettings {
  enabled: boolean;
  /** The key in the install snippet that ties the widget to this workspace. */
  embedKey: string;
  /** Sites allowed to show the widget, e.g. "elegantproducts.ai". Empty means none yet. */
  allowedDomains: string[];
  layout: WidgetLayout;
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
  /**
   * Cloudflare Turnstile on the contact form, in the widget and on the
   * help centre's Contact us. It works only on an install with Turnstile's keys: without them
   * the widget's config says false and nothing is checked.
   */
  spamProtection: boolean;
  /** The widget's form opens a chat. While nobody is online, or once the customer leaves, they get the replies by email. Off, every reply goes by email. */
  liveChat: boolean;
  /** The AI teammate answers a new chat first and brings in a person when needed. */
  aiFirstResponder: boolean;
  /** Where this install serves the widget's script, for the install snippet: APP_URL's /widget.js. Not a setting. */
  scriptUrl: string;
}

/** A website the widget's snippet has loaded on. */
export interface WidgetSite {
  hostname: string;
  /** To the day: a website is noted once a day. */
  lastSeenAt: string;
  /** Whether it is on the allowed websites. If not, the widget doesn't show there. */
  allowed: boolean;
}

/** The widget's settings as the workspace keeps them: everything but the script's address, which the install decides. */
export type StoredWidgetSettings = Omit<WidgetSettings, "scriptUrl">;

/** What Settings → Website widget saves: everything but the embed key, which never changes, and the script's address. */
export type WidgetSettingsInput = Omit<WidgetSettings, "embedKey" | "scriptUrl">;

/** What the widget shows customers and how its forms behave. The allowed sites and the embed key stay private to the dashboard. */
export type WidgetCustomerSettings = Omit<WidgetSettings, "enabled" | "embedKey" | "allowedDomains" | "scriptUrl">;

// ---------- Website widget: the embedded script (public API) ----------
// widget.js on the customer's website reads its config with the embed key, then
// suggests articles, opens them and sends the contact form through these.

/** GET /api/widget/config: everything the widget needs to draw itself on the customer's site. */
export interface WidgetConfig {
  settings: WidgetCustomerSettings;
  workspaceName: string;
  /** As #rrggbb. */
  brandColor: string;
  /** Null shows the workspace's initials. */
  logoUrl: string | null;
  /** The help centre's name, shown in the widget's header. */
  helpCentreName: string;
  /** The workspace's language, and the widget's strings in it (the "widget" namespace). */
  language: string;
  strings: Record<string, unknown>;
  /** How a chat's "Chat ended" screen asks for a rating; null when ratings are off. */
  rating: WidgetRatingSettings | null;
  /** Someone who answers chats is online now. */
  teamOnline: boolean;
  /** While the team is outside business hours, when it opens again (ISO); null while it is open. */
  awayUntil: string | null;
  /** Where customers can email when the form won't send; null while the workspace has no mailbox. */
  supportEmail: string | null;
}

/** How the widget asks for a rating when a chat ends: the satisfaction settings' question, and whether a comment follows. */
export type WidgetRatingSettings = Pick<SatisfactionSettings, "question" | "askForComment">;

/** An article the widget suggests: published, in one of the help centre's public collections. */
export interface WidgetArticleSummary {
  id: Id;
  title: string;
}

/** A public category in the widget's Help, with its articles. Only ones with an article are listed, in the knowledge base's order. */
export interface WidgetCollection {
  id: Id;
  name: string;
  icon: KbCategoryIcon;
  /** In the category's order, as on the help centre. */
  articles: WidgetArticleSummary[];
}

/** A piece of an article's parsed text: a paragraph, a list, an image, or text with its marks (bold, a link…). */
export interface ArticleNode {
  type?: string;
  text?: string;
  attrs?: Record<string, unknown>;
  marks?: { type: string; attrs?: Record<string, unknown> }[];
  content?: ArticleNode[];
}

/** An article opened in the widget, parsed, since widget.js is too small to carry a Markdown parser. */
export interface WidgetArticle extends WidgetArticleSummary {
  body: ArticleNode;
}

/** The widget's form, as POST /api/widget/chats takes it with live chat on, and POST /api/widget/conversations with it off. Empty name or subject when the form doesn't ask. */
export interface WidgetContactMessage {
  embedKey: string;
  name: string;
  email: string;
  subject: string;
  message: string;
  /** A field people never see. Bots fill it in; a message with it filled in is quietly dropped. */
  website: string;
  /** Cloudflare Turnstile's token while the widget's spam protection is on; null when the form showed no check. */
  turnstileToken: string | null;
  /** The returning visitor's token the widget keeps in this browser; null on a first visit. */
  visitorToken: string | null;
}

/** POST /api/widget/conversations: the visitor's token, for the widget to keep. Null when the form was quietly dropped as spam. */
export interface WidgetContactSent {
  visitorToken: string | null;
}

// ---------- Website widget: live chat (public API) ----------
// The widget runs on the customer's website, so it calls the Worker without a
// cookie: starting a chat returns a session token it sends with every later call.

/** One line of the chat as the customer sees it. Internal notes and most events never reach the widget. */
/** A file on a message the widget shows. The widget downloads it with the chat's or the visitor's token. */
export interface WidgetAttachment {
  id: Id;
  fileName: string;
  sizeBytes: number;
  contentType: string;
}

/** What the customer writes in a live chat or in one of their old conversations. Text, files, or both. */
export interface WidgetMessageInput {
  body: string;
  /** Files uploaded first, through the chat's or the visitor's upload route. */
  attachmentIds: Id[];
}

export interface WidgetChatLine {
  id: Id;
  kind: "customer" | "reply" | "event";
  /** For kind "event": a teammate joined, or the chat ended. Null for every other kind. */
  event: "joined" | "ended" | null;
  authorName: string;
  body: string;
  createdAt: string;
  /** Written by the AI teammate. */
  ai: boolean;
  /** The photo of the teammate who replied; null without one, and on every other kind. */
  authorPhotoUrl: string | null;
  /** The files on the message; always empty on an event. */
  attachments: WidgetAttachment[];
}

/** The customer's open chat. */
export interface WidgetChat {
  /** The chat's conversation, as the visitor's list of conversations names it. */
  conversationId: Id;
  status: LiveChat["status"];
  lines: WidgetChatLine[];
  /** The customer already rated this conversation. */
  rated: boolean;
}

/** A chat that just started or was picked up again: the token for the widget's later calls, the chat, and the visitor's token to keep. */
export interface WidgetChatSession {
  token: string;
  chat: WidgetChat;
  visitorToken: string;
}

export interface WidgetChatRating {
  score: SatisfactionScore;
  /** Empty when the customer added none, or comments are off. */
  comment: string;
}

// ---------- Website widget: a returning visitor's conversations (public API) ----------
// The widget keeps a visitor token in the browser and sends it as "Authorization: Bearer".
// It shows the conversations started from that browser; after the visitor types the
// code emailed to an address, every conversation of that address, from any channel.

/** POST /api/widget/visitor/code: email a sign-in code to this address. */
export interface WidgetVisitorCodeRequest {
  embedKey: string;
  email: string;
  turnstileToken: string | null;
  /** The token this browser already has, so the visitor keeps their conversations; null when it has none. */
  visitorToken: string | null;
}

/** The code is on its way: the visitor's token, for the widget to keep and send with the code. */
export interface WidgetVisitorCodeSent {
  visitorToken: string;
}

/** POST /api/widget/visitor/verify: the code from the email. */
export interface WidgetVisitorCodeCheck {
  code: string;
}

/** One of the visitor's conversations in the widget's list. */
export interface WidgetConversationSummary {
  id: Id;
  number: number;
  subject: string;
  channel: TicketChannel;
  /** The team closed it. A reply opens it again. */
  closed: boolean;
  /** A live chat still waiting for, or talking with, a teammate: the widget picks the chat up again rather than replying by message. */
  chatOpen: boolean;
  /** First line of the latest reply or customer message. */
  preview: string;
  lastMessageAt: string;
}

/** GET /api/widget/visitor/conversations: newest first. */
export interface WidgetVisitorHistory {
  /** The address the visitor confirmed with a code; null until they do, when only this browser's conversations show. */
  verifiedEmail: string | null;
  conversations: WidgetConversationSummary[];
}

/** One conversation opened in the widget: the customer's messages, the replies, and the chat's "joined" and "ended" lines. */
export interface WidgetConversation {
  summary: WidgetConversationSummary;
  lines: WidgetChatLine[];
}

// ---------- Website widget: AI answers (public API) ----------

/** The customer's question, asked from the widget before the contact form. */
export interface WidgetAiQuestion {
  embedKey: string;
  question: string;
}

/** A help-centre article the AI teammate's answer is based on. */
export interface WidgetAiSource {
  id: Id;
  title: string;
  /** The article on the help centre. */
  url: string;
}

/** The AI teammate's answer from published articles. `answer` is null when it doesn't know, and then there are no sources. */
export interface WidgetAiAnswer {
  answer: string | null;
  sources: WidgetAiSource[];
}

/** Pushed to the widget's open chat over its event stream. On "changed" the widget fetches the chat again. */
export type WidgetChatEvent = { type: "changed" } | { type: "agent_typing"; agentName: string | null };

// ---------- Setup checklist ----------

/** The open app's first-run steps. Extensions add their own steps on the dashboard, through registerSetupStep. */
export type CoreSetupStepId = "connectEmail" | "installWidget" | "inviteTeam" | "publishArticle" | "setUpProfile" | "sendFirstReply";

/** The signed-in agent's first-run checklist. */
export interface SetupChecklist {
  /** The steps that are done, worked out from the workspace's own data, so a step ticks itself however it got done. */
  completedSteps: CoreSetupStepId[];
  /** This agent hid the checklist. Each agent hides it for themselves; it comes back from the account menu. */
  dismissed: boolean;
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
  /** Sent as a reply when a customer writes in from the widget while the team is closed, and by email too when answersEmail is on. */
  awayReply: { enabled: boolean; answersEmail: boolean; body: string };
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

/** What saveAutomationRule sends: a new rule without `id`, or the changes to the rule with that `id`. */
export interface AutomationRuleInput {
  id?: Id;
  name: string;
  enabled: boolean;
  trigger: AutomationTrigger;
  conditions: AutomationCondition[];
  actions: AutomationAction[];
}

// ---------- Auto-close ----------

/** Closes tickets left in Pending: no reply from anyone for `days` days. The thread then reads "Closed automatically after 7 days in Pending". */
export interface AutoCloseSettings {
  enabled: boolean;
  /** 1 to 365. */
  days: number;
}

// ---------- Data export ----------

/** "running" while the archive is made; "completed" once it can be downloaded. */
export type DataExportStatus = "running" | "completed" | "failed";

/** A copy of everything the workspace holds, as a ZIP of JSON files (shared/data-export.ts describes them). */
export interface DataExport {
  id: Id;
  status: DataExportStatus;
  /** The name of whoever started it. */
  startedByName: string;
  startedAt: string;
  finishedAt: string | null;
  /** The conversations the workspace had when it started, and how many are in the archive so far. */
  conversationsTotal: number;
  conversationsDone: number;
  /** The archive's size, once it is ready. */
  sizeBytes: number | null;
  /** When the archive and this record are deleted: DATA_EXPORT_KEEP_DAYS after it finished. Null while it runs. */
  expiresAt: string | null;
  /** Why it stopped, when it failed. */
  error: string | null;
}

// ---------- People, the workspace and accounts: request inputs ----------

/** The workspace fields updateWorkspace saves; any left out stay as they are. */
export type WorkspacePatch = Partial<Omit<Workspace, "id">>;

/** The profile fields updateProfile saves; any left out stay as they are. */
export type ProfilePatch = Partial<Pick<Profile, "name" | "jobTitle" | "avatarUrl" | "signature">>;

export interface TeamInput {
  id?: Id;
  name: string;
  description: string;
  memberIds: Id[];
}

/** A new account sets its name and password; an existing one signs in with its password. */
export type AcceptInviteInput = { kind: "newAccount"; name: string; password: string } | { kind: "existingAccount"; password: string };

/** A link that confirms a new email address. It works once, for 24 hours. */
export type EmailChangeLink = { status: "valid"; newEmail: string } | { status: "expired" };

/** A link, emailed to a new mailbox's support address, that confirms the workspace may send from it. It works once, for 24 hours. */
export type MailboxConfirmationLink = { status: "valid"; supportAddress: string; workspaceName: string } | { status: "expired" };

/** Whether this install still needs its first workspace. A self-hosted install has one; once it exists, setup is closed for good. */
export interface InstallStatus {
  needsSetup: boolean;
}

/** The first-run setup of a self-hosted install: the workspace and its owner's account. */
export interface InstallSetupInput {
  workspaceName: string;
  name: string;
  email: string;
  password: string;
  /** The IANA timezone the owner's browser is in, like "Europe/London". */
  timezone: string;
}
