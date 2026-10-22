import type {
  Agent,
  AgentAvailability,
  AgentPreferences,
  AiSettings,
  ApiKey,
  Attachment,
  Customer,
  CustomerRating,
  HelpCentreArticle,
  HelpCentreArticleSummary,
  HelpCentreCollectionPage,
  HelpCentreSettings,
  HelpCentreSite,
  Id,
  InboxCounts,
  Invite,
  KbArticle,
  LiveEvent,
  KbCategory,
  Mailbox,
  McpConnection,
  Message,
  Notification,
  PasswordResetLink,
  PresenceActivity,
  Profile,
  Role,
  SatisfactionSettings,
  SavedReply,
  SetupChecklist,
  SearchResults,
  Tag,
  TagColor,
  Team,
  Ticket,
  TicketFilter,
  TicketPatch,
  TicketPresence,
  TicketPriority,
  TicketStatus,
  TicketSummary,
  InTrash,
  TrashKind,
  TrashRecords,
  Assignee,
  WebhookDelivery,
  WebhookEndpoint,
  WebhookEvent,
  AutoCloseSettings,
  AutomationRule,
  BusinessHours,
  BulkTicketResult,
  WidgetSettings,
  Workspace,
  WorkspacePatch,
  ProfilePatch,
  TeamInput,
  AcceptInviteInput,
  EmailChangeLink,
  InstallStatus,
  InstallSetupInput,
} from "../../shared/types";

/**
 * Everything the dashboard can ask the backend. Screens never call fetch
 * directly: they use the hooks in queries.ts, which call this interface.
 * Today the mock in ./mock implements it; the Worker-backed client will
 * implement the same interface, so no screen changes when the backend lands.
 */
export interface ApiClient {
  // Workspace and team
  getWorkspace(): Promise<Workspace>;
  updateWorkspace(patch: WorkspacePatch): Promise<Workspace>;
  getCurrentAgent(): Promise<Agent>;
  /** Sets the signed-in agent's live chat availability. */
  setAvailability(availability: AgentAvailability): Promise<Agent>;
  signIn(input: { email: string; password: string }): Promise<Agent>;
  /** Ends this browser's session. */
  signOut(): Promise<void>;
  getPreferences(): Promise<AgentPreferences>;
  savePreferences(preferences: AgentPreferences): Promise<AgentPreferences>;
  listAgents(): Promise<Agent[]>;
  inviteAgent(input: { email: string; roleId: Id }): Promise<Agent>;
  updateAgentRole(agentId: Id, roleId: Id): Promise<Agent>;
  /** Every role the workspace has: Owner, Admin and Agent, plus any roles an extension adds. */
  listRoles(): Promise<Role[]>;

  // Profile: the signed-in agent's own details
  getProfile(): Promise<Profile>;
  /** Saves the name, job title, photo or email signature. The email and the password have their own calls. */
  updateProfile(patch: ProfilePatch): Promise<Profile>;
  /** Emails a confirmation link to the new address. The email changes once the agent opens it; until then it is the profile's pendingEmail. */
  requestEmailChange(newEmail: string): Promise<Profile>;
  /** Sends the confirmation link for the waiting change again. */
  resendEmailChange(): Promise<Profile>;
  cancelEmailChange(): Promise<Profile>;
  /** Whether a confirmation link from the email-change email still works, and the address it confirms. An unknown link is a 404. Works signed out. */
  getEmailChangeLink(token: string): Promise<EmailChangeLink>;
  /** Makes the new address the account's email. The link stops working after that. Works signed out. */
  confirmEmailChange(token: string): Promise<void>;
  /** Fails with 403 when the current password is wrong. The new one has to meet the rules in shared/password.ts. */
  changePassword(input: { currentPassword: string; newPassword: string }): Promise<void>;

  // Teams
  listTeams(): Promise<Team[]>;
  /** Creates a team, or updates it when `id` is given. Each member's teamIds follow. */
  saveTeam(input: TeamInput): Promise<Team>;

  // Mailboxes and tags
  listMailboxes(): Promise<Mailbox[]>;
  createMailbox(input: { name: string; supportAddress: string }): Promise<Mailbox>;
  listTags(): Promise<Tag[]>;
  createTag(input: { name: string; color: TagColor }): Promise<Tag>;

  // Tickets
  getInboxCounts(): Promise<InboxCounts>;
  listTickets(filter: TicketFilter): Promise<TicketSummary[]>;
  getTicket(ticketId: Id): Promise<Ticket>;
  updateTicket(ticketId: Id, patch: TicketPatch): Promise<Ticket>;
  /** Moves every message of the source ticket into the target (same customer) and closes the source. Can't be undone. Returns the target. */
  mergeTicket(sourceId: Id, targetId: Id): Promise<Ticket>;
  /** Makes one change to many tickets at once. Tickets that can't take it are listed in `failed`; the rest still change. */
  bulkUpdateTickets(ticketIds: Id[], change: BulkTicketChange): Promise<BulkTicketResult>;
  /** Adds a reply or note. `attachmentIds` are files uploaded with uploadAttachment first. A reply that goes by email gets the agent's signature. */
  addMessage(ticketId: Id, input: NewMessageInput): Promise<Message>;
  draftAiReply(ticketId: Id): Promise<string>;
  /** An agent starts an email conversation: creates the ticket with the agent's first message and emails it to the customer. */
  startConversation(input: NewConversationInput): Promise<Ticket>;

  // Live chat
  /** Joins a waiting chat: assigns it to the signed-in agent and tells the customer they joined. */
  acceptChat(ticketId: Id): Promise<Ticket>;
  /** Ends an active chat. Replies after that go to the customer by email. */
  endChat(ticketId: Id): Promise<Ticket>;
  /** Calls `listener` for every live event until the returned function is called. */
  subscribeToLiveEvents(listener: (event: LiveEvent) => void): () => void;

  // Presence: who else is on which ticket, so two agents don't answer the same customer
  /** Calls `listener` with every teammate on every ticket right now, straight away and again whenever it changes, until the returned function is called. */
  subscribeTicketPresence(listener: (presence: TicketPresence[]) => void): () => void;
  /** Tells teammates what the signed-in agent is doing on a ticket; null when they leave it. */
  reportTicketPresence(ticketId: Id, activity: PresenceActivity | null): Promise<void>;

  // Notifications
  /** The signed-in agent's notifications, newest first. */
  listNotifications(): Promise<Notification[]>;
  markNotificationsRead(notificationIds: Id[]): Promise<void>;
  markAllNotificationsRead(): Promise<void>;

  // Saved replies
  listSavedReplies(): Promise<SavedReply[]>;
  saveSavedReply(input: { id?: Id; name: string; body: string }): Promise<SavedReply>;

  // Customers
  listCustomers(search: string): Promise<Customer[]>;
  getCustomer(customerId: Id): Promise<Customer>;
  listCustomerTickets(customerId: Id): Promise<TicketSummary[]>;

  // Knowledge base
  listKbCategories(): Promise<KbCategory[]>;
  listKbArticles(categoryId: Id | null): Promise<KbArticle[]>;
  getKbArticle(articleId: Id): Promise<KbArticle>;
  saveKbArticle(input: KbArticleInput): Promise<KbArticle>;
  /** Stores an image for an article or reply and returns its public URL (R2 in production). */
  uploadImage(file: File): Promise<{ url: string }>;

  // Attachments
  /**
   * Uploads a file for a reply, note or new conversation, calling `onProgress`
   * with how much has gone up (0 to 1). The returned attachment's id goes with
   * the message. Files over MAX_ATTACHMENT_BYTES and programs are refused.
   */
  uploadAttachment(file: File, onProgress: (fraction: number) => void): Promise<Attachment>;
  /**
   * A file's contents, for the viewer's text and PDF previews. Fetching the
   * file first gives those previews a loading and an error state, which an
   * <iframe> pointed at the address can't report.
   */
  readAttachment(attachment: Attachment): Promise<Blob>;

  // Help centre settings
  getHelpCentreSettings(): Promise<HelpCentreSettings>;
  /** Saves everything but the address, which the install (or an extension's custom domain) decides. */
  saveHelpCentreSettings(input: HelpCentreSettingsInput): Promise<HelpCentreSettings>;

  // The public help centre. Production answers these without signing in, and
  // only ever with published articles in public collections.
  getHelpCentreSite(): Promise<HelpCentreSite>;
  getHelpCentreCollection(slug: string): Promise<HelpCentreCollectionPage>;
  /** Counts a view, like the knowledge base's view count. */
  getHelpCentreArticle(slug: string): Promise<HelpCentreArticle>;
  /** Articles that contain every word of the query, best match first. Needs at least 2 characters. */
  searchHelpCentre(query: string): Promise<HelpCentreArticleSummary[]>;
  /** A reader's answer to "Was this helpful?". */
  rateHelpCentreArticle(articleId: Id, helpful: boolean): Promise<void>;

  // Website widget
  getWidgetSettings(): Promise<WidgetSettings>;
  saveWidgetSettings(settings: Omit<WidgetSettings, "embedKey">): Promise<WidgetSettings>;

  // Satisfaction ratings
  getSatisfactionSettings(): Promise<SatisfactionSettings>;
  saveSatisfactionSettings(settings: SatisfactionSettings): Promise<SatisfactionSettings>;
  /** The customer's ratings, newest first. Conversations in Trash are left out. */
  listCustomerRatings(customerId: Id): Promise<CustomerRating[]>;
  // Business hours and automations
  getBusinessHours(): Promise<BusinessHours>;
  /** Refuses ranges that end before they start or overlap, and an out-of-hours reply with no text. */
  saveBusinessHours(hours: BusinessHours): Promise<BusinessHours>;
  /** Every rule not in Trash, in the order they run. Rules go to Trash through moveToTrash("automationRule", id). */
  listAutomationRules(): Promise<AutomationRule[]>;
  /** Creates a rule at the bottom of the list, or updates it when `id` is given. */
  saveAutomationRule(input: AutomationRuleInput): Promise<AutomationRule>;
  /** Puts the rules in this order. `ruleIds` lists every rule that isn't in Trash. */
  reorderAutomationRules(ruleIds: Id[]): Promise<AutomationRule[]>;
  getAutoClose(): Promise<AutoCloseSettings>;
  /** Refuses days outside 1 to 365. Closes any ticket already past the new limit straight away. */
  saveAutoClose(settings: AutoCloseSettings): Promise<AutoCloseSettings>;

  // AI teammate
  getAiSettings(): Promise<AiSettings>;
  saveAiSettings(input: AiSettingsInput): Promise<AiSettings>;

  // Search
  /** Tickets, messages, customers, articles, saved replies and teammates. Needs at least 2 characters. */
  search(query: string): Promise<SearchResults>;

  // Trash
  // Every kind of record goes through the same five calls. Normal lists, counts and search never include trashed records.
  /** Moves a record to Trash. It can be restored for TRASH_RETENTION_DAYS days, then it is deleted for good. */
  moveToTrash(kind: TrashKind, id: Id): Promise<void>;
  restoreFromTrash(kind: TrashKind, id: Id): Promise<void>;
  /** Deletes a record that is in Trash, for good. It can't be undone. */
  deleteForever(kind: TrashKind, id: Id): Promise<void>;
  /** Everything of one kind in Trash, most recently trashed first. */
  listTrash<Kind extends TrashKind>(kind: Kind): Promise<Array<InTrash<TrashRecords[Kind]>>>;
  restoreAllFromTrash(kind: TrashKind): Promise<void>;

  // API keys and MCP
  listApiKeys(): Promise<ApiKey[]>;
  /** Returns the full key once; it is never shown again. */
  createApiKey(name: string): Promise<{ apiKey: ApiKey; secret: string }>;
  revokeApiKey(apiKeyId: Id): Promise<void>;
  getMcpServerUrl(): Promise<string>;
  listMcpConnections(): Promise<McpConnection[]>;
  revokeMcpConnection(connectionId: Id): Promise<void>;

  // Account: password reset and invites. Their pages sit outside the app frame, before anyone is signed in.
  /** Emails a reset link when the address has an account. It answers the same either way, so nobody can find out who has one. */
  requestPasswordReset(email: string): Promise<void>;
  /** Whether a reset link still works, and whose it is. An unknown link is a 404. */
  getPasswordResetLink(token: string): Promise<PasswordResetLink>;
  /** Sets a new password from a reset link. The link stops working after that. */
  resetPassword(input: { token: string; password: string }): Promise<void>;
  /** An invite as its link shows it. An unknown link is a 404. */
  getInvite(token: string): Promise<Invite>;
  /** Joins the workspace the invite is for, by creating the account or signing in to the one the email already has. */
  acceptInvite(token: string, input: AcceptInviteInput): Promise<Agent>;

  // First-run setup of a self-hosted install, before anyone can sign in.
  getInstallStatus(): Promise<InstallStatus>;
  /** Creates the workspace and its owner, and signs the owner in. Refused with a 409 once the install has a workspace. */
  setUpInstall(input: InstallSetupInput): Promise<Agent>;

  // Webhooks. An endpoint goes to Trash through the Trash calls, as the kind "webhookEndpoint".
  listWebhookEndpoints(): Promise<WebhookEndpoint[]>;
  /** Returns the signing secret once; afterwards only its last four characters come back. */
  createWebhookEndpoint(input: { url: string; events: WebhookEvent[] }): Promise<{ endpoint: WebhookEndpoint; secret: string }>;
  /** Changes the URL and events. The signing secret and the delivery log stay as they are. */
  updateWebhookEndpoint(endpointId: Id, input: { url: string; events: WebhookEvent[] }): Promise<WebhookEndpoint>;
  setWebhookEndpointEnabled(endpointId: Id, enabled: boolean): Promise<WebhookEndpoint>;
  /** Replaces the signing secret straight away and returns the new one, once. */
  rollWebhookSecret(endpointId: Id): Promise<{ endpoint: WebhookEndpoint; secret: string }>;
  /** Sends a sample event to the endpoint now and returns how it went. */
  sendWebhookTestEvent(endpointId: Id): Promise<WebhookDelivery>;
  /** The endpoint's recent deliveries, newest first. */
  listWebhookDeliveries(endpointId: Id): Promise<WebhookDelivery[]>;
  /** Sends a delivery's request again and returns the new delivery. */
  resendWebhookDelivery(deliveryId: Id): Promise<WebhookDelivery>;
  // Setup checklist
  /** Which first-run steps the workspace has done, and whether the signed-in agent hid the checklist. */
  getSetupChecklist(): Promise<SetupChecklist>;
  /** Hides the checklist for the signed-in agent, or shows it again. */
  setSetupChecklistDismissed(dismissed: boolean): Promise<SetupChecklist>;
}

/**
 * One change to many tickets, from the ticket list's bulk actions. "removeTag"
 * and "restore" are how Undo takes back "addTag" and "trash".
 */
export type BulkTicketChange =
  | { kind: "assign"; assignee: Assignee }
  | { kind: "status"; status: TicketStatus }
  | { kind: "priority"; priority: TicketPriority }
  | { kind: "addTag"; tagId: Id }
  | { kind: "removeTag"; tagId: Id }
  | { kind: "trash" }
  | { kind: "restore" };

export interface NewMessageInput {
  kind: "reply" | "note";
  body: string;
  attachmentIds: Id[];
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

export interface AutomationRuleInput {
  id?: Id;
  name: string;
  enabled: boolean;
  trigger: AutomationRule["trigger"];
  conditions: AutomationRule["conditions"];
  actions: AutomationRule["actions"];
}

export interface KbArticleInput {
  id?: Id;
  categoryId: Id;
  title: string;
  body: string;
  status: KbArticle["status"];
}

export type HelpCentreSettingsInput = Omit<HelpCentreSettings, "url">;

export interface AiSettingsInput extends Omit<AiSettings, "keyHint"> {
  /** Only sent when the agent pastes a new key. */
  apiKey?: string;
}

/** An error the screens can show as-is: what happened and what to do. */
export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "ApiError";
  }
}
