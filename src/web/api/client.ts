import type {
  Agent,
  SignInResult,
  AgentAvailability,
  AgentPreferences,
  AiSettings,
  AiSettingsInput,
  ApiKey,
  Attachment,
  OriginalEmail,
  Customer,
  FluentCartApproval,
  FluentCartSettings,
  FluentCartSettingsInput,
  CustomerRating,
  DataExport,
  HelpCentrePreview,
  HelpCentreSettings,
  HelpCentreSettingsInput,
  Id,
  InboxCounts,
  Invite,
  KbArticle,
  KbArticleInput,
  LiveEvent,
  KbCategory,
  KbCategoryInput,
  Mailbox,
  InboundEmailSetup,
  SenderDomain,
  OutboxEmail,
  McpConnection,
  McpConsentDecision,
  McpConsentRequest,
  Message,
  Notification,
  PasswordResetLink,
  PushDevice,
  PushDeviceInput,
  PushTestMessage,
  PresenceActivity,
  Profile,
  ReplyDraft,
  ReplyDraftInput,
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
  TicketSummary,
  InTrash,
  TrashKind,
  TrashRecords,
  WebhookDelivery,
  WebhookEndpoint,
  WebhookEvent,
  AutoCloseSettings,
  AutomationRule,
  AutomationRuleInput,
  BusinessHours,
  BulkTicketResult,
  BulkTicketChange,
  NewMessageInput,
  NewConversationInput,
  WidgetSettings,
  WidgetSettingsInput,
  WidgetSite,
  Workspace,
  WorkspacePatch,
  ProfilePatch,
  TeamInput,
  AcceptInviteInput,
  EmailChangeLink,
  MailboxConfirmationLink,
  InstallStatus,
  InstallSetupInput,
  StoreConnectionTest,
  StoreLicenceKey,
  StoreLicenceSite,
  StorePurchases,
  SiteConnectionDecision,
  SiteConnectionRequest,
  SiteWorkspace,
  TicketLicenceRef,
  WorkspaceUnread,
} from "../../shared/types";
import type { ListPage } from "../../shared/pages";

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
  signIn(input: { email: string; password: string }): Promise<SignInResult>;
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
  /** Needs the current password. Emails a confirmation link to the new address, and a notice to the current one. The email changes once the agent opens the link; until then it is the profile's pendingEmail. */
  requestEmailChange(input: { newEmail: string; currentPassword: string }): Promise<Profile>;
  /** Sends the confirmation link for the waiting change again. */
  resendEmailChange(): Promise<Profile>;
  cancelEmailChange(): Promise<Profile>;
  /** Whether a confirmation link from the email-change email still works, and the address it confirms. An unknown link is a 404. Works signed out. */
  getEmailChangeLink(token: string): Promise<EmailChangeLink>;
  /** Makes the new address the account's email. The link stops working after that. Works signed out. */
  confirmEmailChange(token: string): Promise<void>;
  /** Whether a link from a support-address confirmation email still works, and the address it confirms. An unknown link is a 404. Works signed out. */
  getMailboxConfirmationLink(token: string): Promise<MailboxConfirmationLink>;
  /** Confirms the mailbox's support address, so replies go out from it. The link stops working after that. Works signed out. */
  confirmMailbox(token: string): Promise<void>;
  /** Fails with 403 when the current password is wrong. The new one has to meet the rules in shared/password.ts. */
  changePassword(input: { currentPassword: string; newPassword: string }): Promise<void>;

  // Teams
  listTeams(): Promise<Team[]>;
  /** Creates a team, or updates it when `id` is given. Each member's teamIds follow. */
  saveTeam(input: TeamInput): Promise<Team>;

  // Mailboxes and tags
  listMailboxes(): Promise<Mailbox[]>;
  /** Adds a mailbox and emails a confirmation link to its support address. */
  createMailbox(input: { name: string; supportAddress: string }): Promise<Mailbox>;
  /** Emails a fresh confirmation link to the support address; the earlier one stops working. A 429 within a minute of the last one, a 409 once it's confirmed. */
  resendMailboxConfirmation(mailboxId: Id): Promise<Mailbox>;
  /** The domain mailboxes receive on, and whether its Email Routing still needs setting up. */
  getInboundEmailSetup(): Promise<InboundEmailSetup>;
  /** The DNS records that let replies go out from the mailbox's support address. Null when this install doesn't manage sending domains. */
  getSenderDomain(mailboxId: Id): Promise<SenderDomain | null>;
  /** Asks the email provider to look the records up now. Updates the mailbox's outboundStatus. */
  verifySenderDomain(mailboxId: Id): Promise<SenderDomain>;
  /** Development only: the email the server kept instead of sending, newest first. */
  listOutbox(): Promise<OutboxEmail[]>;
  listTags(): Promise<Tag[]>;
  createTag(input: { name: string; color: TagColor }): Promise<Tag>;

  // Tickets
  getInboxCounts(): Promise<InboxCounts>;
  /** Unread tickets that are the signed-in person's or nobody's, in each workspace they belong to. */
  getUnreadByWorkspace(): Promise<WorkspaceUnread[]>;
  /** One page of a view, LIST_PAGE_SIZE tickets starting at `offset`, and the view's total. */
  listTickets(filter: TicketFilter, offset: number): Promise<ListPage<TicketSummary>>;
  /** Loading a ticket doesn't mark it read: markTicketRead does. */
  getTicket(ticketId: Id): Promise<Ticket>;
  updateTicket(ticketId: Id, patch: TicketPatch): Promise<Ticket>;
  /** Moves every message of the source ticket into the target (same customer) and closes the source. Can't be undone. Returns the target. */
  mergeTicket(sourceId: Id, targetId: Id): Promise<Ticket>;
  /** Makes one change to many tickets at once. Tickets that can't take it are listed in `failed`; the rest still change. */
  bulkUpdateTickets(ticketIds: Id[], change: BulkTicketChange): Promise<BulkTicketResult>;
  /** Adds a reply or note. `attachmentIds` are files uploaded with uploadAttachment first. A reply that goes by email gets the agent's signature. */
  addMessage(ticketId: Id, input: NewMessageInput): Promise<Message>;
  /** The tickets the signed-in agent has a draft on. */
  listDraftTicketIds(): Promise<Id[]>;
  /** The signed-in agent's unsent reply or note on the ticket, or null. Only they see it. */
  getReplyDraft(ticketId: Id): Promise<ReplyDraft | null>;
  /** Replaces their draft; an empty body removes it. Sending a message removes it too. */
  saveReplyDraft(ticketId: Id, draft: ReplyDraftInput): Promise<ReplyDraft | null>;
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
  /** The agent has the ticket on screen: marks it and their notifications about it read. */
  markTicketRead(ticketId: Id): Promise<void>;
  markAllNotificationsRead(): Promise<void>;
  /** Moves the session to the workspace the ticket is in, when the person belongs to it. Reload the page afterwards. */
  enterTicketWorkspace(ticketId: Id): Promise<void>;
  /** The key a browser subscribes to push with. */
  getPushPublicKey(): Promise<string>;
  /** The devices the signed-in agent turned push on for. */
  listPushDevices(): Promise<PushDevice[]>;
  registerPushDevice(input: PushDeviceInput): Promise<PushDevice>;
  removePushDevice(deviceId: Id): Promise<void>;
  /** Sends a test notification to one of the agent's devices. */
  testPushDevice(deviceId: Id, message: PushTestMessage): Promise<void>;

  // Saved replies
  listSavedReplies(): Promise<SavedReply[]>;
  saveSavedReply(input: { id?: Id; name: string; body: string }): Promise<SavedReply>;

  // Customers
  /** One page of the matching customers, LIST_PAGE_SIZE starting at `offset`, by name, and how many match. */
  listCustomers(search: string, offset: number): Promise<ListPage<Customer>>;
  getCustomer(customerId: Id): Promise<Customer>;
  listCustomerTickets(customerId: Id): Promise<TicketSummary[]>;

  // Knowledge base
  listKbCategories(): Promise<KbCategory[]>;
  /** Adds a category at the end of the knowledge base, private on the help centre until Settings → Help centre makes it public. */
  createKbCategory(input: KbCategoryInput): Promise<KbCategory>;
  /** Renames a category and changes its description and icon. Its slug follows the name. */
  updateKbCategory(categoryId: Id, input: KbCategoryInput): Promise<KbCategory>;
  /** Puts every category in this order, the help centre's too, and returns them. */
  reorderKbCategories(categoryIds: Id[]): Promise<KbCategory[]>;
  /** Deletes an empty category for good. One with articles, counting any in Trash, is refused. */
  deleteKbCategory(categoryId: Id): Promise<void>;
  /** Every article, most recently updated first; or one category's, in its order. */
  listKbArticles(categoryId: Id | null): Promise<KbArticle[]>;
  /** Puts a category's articles in this order, the help centre's and the widget's too, and returns them. */
  reorderKbArticles(categoryId: Id, articleIds: Id[]): Promise<KbArticle[]>;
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
  /** A customer's email as it was sent, for a message with hasOriginalEmail. */
  readOriginalEmail(messageId: Id): Promise<OriginalEmail>;

  // Help centre settings
  getHelpCentreSettings(): Promise<HelpCentreSettings>;
  /** Saves everything but the address, which the install (or an extension's custom domain) decides. */
  /** Saves only the fields given, as do the other settings below that take a Partial. */
  saveHelpCentreSettings(changes: Partial<HelpCentreSettingsInput>): Promise<HelpCentreSettings>;
  /** A short-lived link that opens the help centre even while it's off, on whichever address it has. */
  createHelpCentrePreview(): Promise<HelpCentrePreview>;

  // Website widget
  getWidgetSettings(): Promise<WidgetSettings>;
  saveWidgetSettings(changes: Partial<WidgetSettingsInput>): Promise<WidgetSettings>;
  /** The websites the widget has loaded on, allowed or not. */
  listWidgetSites(): Promise<WidgetSite[]>;
  /** Adds one website to the allowed ones. */
  allowWidgetSite(hostname: string): Promise<WidgetSettings>;

  // Satisfaction ratings
  getSatisfactionSettings(): Promise<SatisfactionSettings>;
  saveSatisfactionSettings(changes: Partial<SatisfactionSettings>): Promise<SatisfactionSettings>;
  /** The customer's ratings, newest first. Conversations in Trash are left out. */
  listCustomerRatings(customerId: Id): Promise<CustomerRating[]>;
  // Business hours and automations
  getBusinessHours(): Promise<BusinessHours>;
  /** Refuses ranges that end before they start or overlap, and an out-of-hours reply with no text. */
  saveBusinessHours(changes: Partial<BusinessHours>): Promise<BusinessHours>;
  /** Every rule not in Trash, in the order they run. Rules go to Trash through moveToTrash("automationRule", id). */
  listAutomationRules(): Promise<AutomationRule[]>;
  /** Creates a rule at the bottom of the list, or updates it when `id` is given. */
  saveAutomationRule(input: AutomationRuleInput): Promise<AutomationRule>;
  /** Puts the rules in this order. `ruleIds` lists every rule that isn't in Trash. */
  reorderAutomationRules(ruleIds: Id[]): Promise<AutomationRule[]>;
  getAutoClose(): Promise<AutoCloseSettings>;
  /** Refuses days outside 1 to 365. Closes any ticket already past the new limit straight away. */
  saveAutoClose(changes: Partial<AutoCloseSettings>): Promise<AutoCloseSettings>;

  // AI teammate
  getAiSettings(): Promise<AiSettings>;
  saveAiSettings(changes: Partial<AiSettingsInput>): Promise<AiSettings>;

  // Stores
  /**
   * What each connected store knows about the customer, by their email: one answer per store, none when no store
   * is connected. Answers can be up to 10 minutes old; `refresh` asks the stores again.
   */
  getCustomerPurchases(customerId: Id, refresh: boolean): Promise<StorePurchases[]>;
  /** The sites one of the ticket's customer's licences is active on, read from the store now. */
  getLicenceSites(ref: TicketLicenceRef): Promise<StoreLicenceSite[]>;
  /** The licence's whole key. The ticket's history records who copied it. */
  copyLicenceKey(ref: TicketLicenceRef): Promise<StoreLicenceKey>;
  /** Changing a licence in the store: needs changeLicences, and Settings → FluentCart to allow it. The ticket's history records each. */
  removeLicenceSite(ref: TicketLicenceRef, siteId: string): Promise<void>;
  extendLicence(ref: TicketLicenceRef, expiresAt: string): Promise<void>;
  replaceLicenceKey(ref: TicketLicenceRef): Promise<void>;
  // Settings → FluentCart. The application password never comes back.
  getFluentCartSettings(): Promise<FluentCartSettings>;
  /** Needs the application password when connecting, and when the address or username changes. */
  saveFluentCartSettings(input: FluentCartSettingsInput): Promise<FluentCartSettings>;
  /** Lets people whose role has changeLicences change licences in the store, or stops them. */
  saveLicenceActions(allowed: boolean): Promise<FluentCartSettings>;
  /** Finds the WordPress screen where the store's owner approves the connection. */
  startFluentCartApproval(storeUrl: string): Promise<FluentCartApproval>;
  /** Reads one row of each list with the saved credentials and says what, if anything, is wrong. A 409 before connecting. */
  testFluentCartConnection(): Promise<StoreConnectionTest>;
  /** Forgets the credentials and everything looked up from the store. */
  disconnectFluentCart(): Promise<void>;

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
  /** The connect page (/connect): what the app asking to connect wants. `request` is the query the app's sign-in opened the page with. */
  getMcpConsent(request: string): Promise<McpConsentRequest>;
  /** Allow or Cancel on the connect page; the answer says where to send the browser back to the app. Allow names the workspaces the app may reach. */
  allowMcpConsent(input: { handle: string; workspaceIds: Id[] }): Promise<McpConsentDecision>;
  denyMcpConsent(handle: string): Promise<McpConsentDecision>;
  /** /connect-site: the WordPress site asking to show the chat widget, read from the address it returns to. */
  getSiteConnection(returnUrl: string): Promise<SiteConnectionRequest>;
  allowSiteConnection(input: { returnUrl: string; workspaceId: Id }): Promise<SiteConnectionDecision>;
  /** Moves the session to the workspace whose widget has this key, when the person manages its settings. */
  openSiteWorkspace(workspaceKey: string): Promise<SiteWorkspace>;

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
  // Export data. The archive downloads from dataExportUrl (api/index.ts).
  /** The workspace's exports, newest first, until each expires. The mock moves a running one forward on each call; the Worker's run as background jobs. */
  listDataExports(): Promise<DataExport[]>;
  /** Starts an export of everything the workspace holds. A 409 while one is running. */
  startDataExport(): Promise<DataExport>;
  // Setup checklist
  /** Which first-run steps the workspace has done, and whether the signed-in agent hid the checklist. */
  getSetupChecklist(): Promise<SetupChecklist>;
  /** Hides the checklist for the signed-in agent, or shows it again. */
  setSetupChecklistDismissed(dismissed: boolean): Promise<SetupChecklist>;
}

/** The status of an ApiError for a call that never got an answer (offline, blocked, the server unreachable). */
export const NETWORK_ERROR_STATUS = 0;

/**
 * A failed call. For a 4xx the message is the Worker's own sentence about what
 * to fix, ready to show. For a network failure, a 5xx, a 413 or a 429 it is
 * our own sentence in the app's language; screens show a 5xx with their own
 * wording instead (see errorMessage).
 */
export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "ApiError";
  }
}
