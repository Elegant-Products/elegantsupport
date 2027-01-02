import type { Agent, Attachment, KbArticle, KbCategory, LiveChat, ReplyDraft, Ticket, TrashKind } from "../../../shared/types";
import { firstName } from "../../lib/format";
import { TOO_LARGE_FOR_ONE_EMAIL_MESSAGE, tooLargeForItsEmail } from "../../../shared/attachments";
import { isUploadableImageType } from "../../../shared/images";
import { inCategoryOrder, lastPlace } from "../../../shared/knowledge-base";
import { articleSlug, categorySlug } from "../../../shared/slugs";
import { inIdOrder } from "../../lib/reorder";
import { ApiError, type ApiClient } from "../client";
import * as data from "./fixtures";
import { respond } from "./simulate";
import { searchEverything } from "./search";
import { appendMessage, currentAgent, findRole, findTicket, newId, notFound, rememberAvailability, rememberPreferences, store } from "./store";
import { simulateCustomerReply, subscribe } from "./live-chat";
import { markAllRead, markReadForTicket, notificationsNewestFirst } from "./notifications";
import { presentTeam, saveTeam } from "./teams";
import { presentTicket, summarise } from "./tickets";
import { checkNotMerged, checkNotTrashed, endLiveChat, updateTicketFields } from "./ticket-update";
import { bulkUpdateTickets } from "./bulk";
import { deleteForever, listTrash, moveToTrash, notTrashed, restoreAllFromTrash, restoreFromTrash } from "./trash";
import { registerCoreTrashKinds } from "./trash-kinds";
import { ticketsMatching } from "./ticket-views";
import { countInboxViews, countUnreadForAgent, newestFirst } from "../../../shared/inbox-views";
import { checkNameIsFree } from "./names";
import { startConversation } from "./conversations";
import { mergeTickets } from "./merge";
import { reportTicketPresence, subscribeTicketPresence } from "./presence";
import { readAttachment, uploadAttachment, uploadedAttachments } from "./attachments";
import {
  cancelEmailChange,
  changePassword,
  confirmEmailChange,
  getEmailChangeLink,
  presentProfile,
  requestEmailChange,
  resendEmailChange,
  signatureForMessage,
  updateProfile,
} from "./profile";
import { installStatus, setUpInstall } from "./install";
import { getSatisfactionSettings, listCustomerRatings, saveSatisfactionSettings } from "./satisfaction";
import * as webhooks from "./webhooks";
import * as mailboxes from "./mailboxes";
import { acceptInvite, addDemoInvitees, getInvite, getPasswordResetLink, requestPasswordReset, resetPassword } from "./account";
import { setSetupChecklistDismissed, setupChecklist } from "./setup-checklist";
import { forgetPublicCategory, helpCentrePreview, helpCentreSettings, saveHelpCentreSettings } from "./help-centre";
import { allowWidgetSite, listWidgetSites, withScriptUrl } from "./widget";
import { automationStore } from "./automations-store";
import { saveBusinessHours } from "./business-hours";
import { listRules, registerAutomationRuleTrashKind, reorderRules, saveRule } from "./automation-rules";
import { runAutomations } from "./automation-engine";
import { closeStalePendingTickets, saveAutoClose } from "./auto-close";
import { allowMcpConsent, denyMcpConsent, getMcpConsent } from "./mcp-consent";
import { allowSiteConnection, getSiteConnection, openSiteWorkspace } from "./site-connection";
import * as dataExports from "./data-export";
import * as stores from "./stores";
import { dashboardPage, pageOf } from "../../../shared/pages";

/**
 * In-memory ApiClient for the dummy frontend. Each call waits a little like
 * a real network request, and any method listed in ?fail=… throws, so every
 * screen's loading and error states can be seen and checked.
 */

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new ApiError("We couldn't read that file. Try another one.", 400));
    reader.readAsDataURL(file);
  });
}

/** The signed-in agent's unsent replies and notes, by ticket. */
const replyDrafts = new Map<string, ReplyDraft>();

/** A category's articles that aren't in Trash, in its order. */
function articlesIn(categoryId: string): KbArticle[] {
  return notTrashed(store.kbArticles)
    .filter((article) => article.categoryId === categoryId)
    .sort(inCategoryOrder);
}

/** The place after a category's last article, counting any in Trash, as the Worker does. */
function lastPlaceInCategory(categoryId: string): number {
  return lastPlace(store.kbArticles.filter((article) => article.categoryId === categoryId));
}

/** Slugs of every other article, in Trash or not, as the Worker counts them. */
function otherArticleSlugs(articleId: string | undefined): Set<string> {
  const slugs = new Set<string>();
  for (const article of store.kbArticles) {
    if (article.id !== articleId) {
      slugs.add(article.slug);
    }
  }
  return slugs;
}

/** The slug a category name gives, refusing a name another category has, as the Worker does. */
function mockCategorySlug(name: string, ownId: string | null): string {
  const otherSlugs = new Set<string>();
  for (const category of store.kbCategories) {
    if (category.id === ownId) {
      continue;
    }
    if (category.name.toLowerCase() === name.toLowerCase()) {
      throw new ApiError(`You already have a category called ${category.name}. Choose another name.`, 409);
    }
    otherSlugs.add(category.slug);
  }
  return categorySlug(name, otherSlugs);
}

function visibleTickets(): Ticket[] {
  return notTrashed(store.tickets);
}

function fileNames(attachments: Attachment[]): string {
  const names: string[] = [];
  for (const attachment of attachments) {
    names.push(attachment.fileName);
  }
  return names.join(", ");
}

function chatOf(ticket: Ticket): LiveChat {
  if (!ticket.chat) {
    throw new ApiError("This ticket isn't a live chat.", 400);
  }
  return ticket.chat;
}

const PUSH_NEEDS_SERVER = "Push notifications come from an Elegant Support server, so the demo can't send them.";

export function createMockApi(): ApiClient {
  registerCoreTrashKinds();
  addDemoInvitees();
  webhooks.registerWebhookTrashKind();
  registerAutomationRuleTrashKind();
  closeStalePendingTickets();
  return {
    // ---------- Workspace and team ----------
    getWorkspace: () => respond("getWorkspace", () => store.workspace),
    updateWorkspace: (patch) =>
      respond("updateWorkspace", () => {
        store.workspace = { ...store.workspace, ...patch };
        return store.workspace;
      }),
    getCurrentAgent: () => respond("getCurrentAgent", currentAgent),
    setAvailability: (availability) =>
      respond("setAvailability", () => {
        const me = currentAgent();
        me.availability = availability;
        rememberAvailability(availability);
        return me;
      }),
    signIn: ({ email, password }) =>
      respond("signIn", () => {
        const agent = store.agents.find((candidate) => candidate.email.toLowerCase() === email.trim().toLowerCase());
        // Demo rule: any known teammate's email works with any password of 8 or more characters.
        if (!agent || password.length < 8) {
          throw new ApiError("That email and password don't match. Check them and try again.", 401);
        }
        if (agent.trashedAt !== null) {
          throw new ApiError("This account was removed from the workspace. Ask an admin to restore it from Trash.", 403);
        }
        return { agent };
      }),
    signOut: () => respond("signOut", () => undefined),
    getPreferences: () => respond("getPreferences", () => store.preferences),
    savePreferences: (preferences) =>
      respond("savePreferences", () => {
        store.preferences = { ...preferences };
        rememberPreferences(store.preferences);
        return store.preferences;
      }),
    listAgents: () => respond("listAgents", () => notTrashed(store.agents)),
    inviteAgent: ({ email, roleId }) =>
      respond("inviteAgent", () => {
        findRole(roleId);
        const existing = store.agents.find((agent) => agent.email.toLowerCase() === email.toLowerCase());
        if (existing && existing.trashedAt !== null) {
          throw new ApiError(`${email} is in Trash. Restore them from Trash instead.`, 409);
        }
        if (existing) {
          throw new ApiError(`${email} is already on your team.`, 409);
        }
        const agent: Agent = {
          id: newId("ag"),
          name: email.split("@")[0],
          email,
          roleId,
          status: "invited",
          availability: "away",
          avatarUrl: null,
          jobTitle: "",
          teamIds: [],
          stats: { avgFirstResponseMinutes: null, chatsHandled: 0 },
          trashedAt: null,
        };
        store.agents = [...store.agents, agent];
        return agent;
      }),
    updateAgentRole: (agentId, roleId) =>
      respond("updateAgentRole", () => {
        const agent = store.agents.find((candidate) => candidate.id === agentId) ?? notFound("teammate");
        agent.roleId = findRole(roleId).id;
        return agent;
      }),
    listRoles: () => respond("listRoles", () => notTrashed(store.roles)),

    // ---------- Profile ----------
    getProfile: () => respond("getProfile", presentProfile),
    updateProfile: (patch) => respond("updateProfile", () => updateProfile(patch)),
    requestEmailChange: ({ newEmail, currentPassword }) => respond("requestEmailChange", () => requestEmailChange(newEmail, currentPassword)),
    resendEmailChange: () => respond("resendEmailChange", resendEmailChange),
    cancelEmailChange: () => respond("cancelEmailChange", cancelEmailChange),
    getEmailChangeLink: (token) => respond("getEmailChangeLink", () => getEmailChangeLink(token)),
    confirmEmailChange: (token) => respond("confirmEmailChange", () => confirmEmailChange(token)),
    getMailboxConfirmationLink: (token) => respond("getMailboxConfirmationLink", () => mailboxes.getMailboxConfirmationLink(token)),
    confirmMailbox: (token) => respond("confirmMailbox", () => mailboxes.confirmMailbox(token)),
    changePassword: ({ currentPassword, newPassword }) => respond("changePassword", () => changePassword(currentPassword, newPassword)),

    // ---------- Teams ----------
    listTeams: () => respond("listTeams", () => notTrashed(store.teams).map(presentTeam)),
    saveTeam: (input) => respond("saveTeam", () => saveTeam(input)),

    // ---------- Mailboxes and tags ----------
    listMailboxes: () => respond("listMailboxes", () => store.mailboxes),
    createMailbox: (input) => respond("createMailbox", () => mailboxes.createMailbox(input)),
    resendMailboxConfirmation: (mailboxId) => respond("resendMailboxConfirmation", () => mailboxes.resendMailboxConfirmation(mailboxId)),
    getInboundEmailSetup: () => respond("getInboundEmailSetup", mailboxes.inboundEmailSetup),
    getSenderDomain: (mailboxId) => respond("getSenderDomain", () => mailboxes.senderDomain(mailboxId)),
    verifySenderDomain: (mailboxId) => respond("verifySenderDomain", () => mailboxes.verifySenderDomain(mailboxId)),
    // The mock sends no email, so its outbox stays empty; the Worker's fills while no Postmark token is set.
    listOutbox: () => respond("listOutbox", () => []),
    listTags: () => respond("listTags", () => notTrashed(store.tags)),
    createTag: ({ name, color }) =>
      respond("createTag", () => {
        checkNameIsFree(store.tags, name, undefined, "tag");
        const tag = { id: newId("tg"), name, color, trashedAt: null };
        store.tags = [...store.tags, tag];
        return tag;
      }),

    // ---------- Tickets ----------
    getInboxCounts: () =>
      respond("getInboxCounts", () => ({
        ...countInboxViews(visibleTickets(), data.currentAgentId),
        // Whether the workspace has ever had a conversation, for the first-run empty inbox.
        hasConversations: store.tickets.length > 0,
      })),
    // The mock has tickets in one workspace only.
    getUnreadByWorkspace: () =>
      respond("getUnreadByWorkspace", () => [{ workspaceId: store.workspace.id, unread: countUnreadForAgent(visibleTickets(), data.currentAgentId) }]),
    listTickets: (filter, offset) => respond("listTickets", () => pageOf(ticketsMatching(visibleTickets(), filter).map(summarise), dashboardPage(offset))),
    getTicket: (ticketId) =>
      respond("getTicket", () => {
        // A ticket in Trash still opens, so the screen can say so and offer to restore it.
        return presentTicket(findTicket(ticketId));
      }),
    updateTicket: (ticketId, patch) =>
      respond("updateTicket", () => {
        const ticket = findTicket(ticketId);
        updateTicketFields(ticket, patch);
        return presentTicket(ticket);
      }),
    mergeTicket: (sourceId, targetId) => respond("mergeTicket", () => presentTicket(mergeTickets(sourceId, targetId))),
    // Bulk actions in the ticket list
    bulkUpdateTickets: (ticketIds, change) => respond("bulkUpdateTickets", () => bulkUpdateTickets(ticketIds, change)),
    addMessage: (ticketId, { kind, body, attachmentIds, finish, askForRating }) =>
      respond("addMessage", () => {
        const ticket = findTicket(ticketId);
        // The same refusals as the Worker (domain/replies.ts → addAgentMessage).
        checkNotMerged(ticket);
        checkNotTrashed(ticket);
        if (body.trim() === "" && attachmentIds.length === 0) {
          throw new ApiError("Write a message before sending.", 422);
        }
        const me = currentAgent();
        const attachments = uploadedAttachments(attachmentIds);
        if (tooLargeForItsEmail(kind, ticket.chat, attachments)) {
          throw new ApiError(TOO_LARGE_FOR_ONE_EMAIL_MESSAGE, 422);
        }
        if (replyDrafts.get(ticketId)?.kind === kind) {
          replyDrafts.delete(ticketId);
        }
        const message = appendMessage(ticket, { kind, authorId: me.id, authorName: me.name, body, event: null });
        message.attachments = attachments;
        message.signature = signatureForMessage(ticket, kind);
        // A message that is only files previews as their names.
        if (body.trim() === "" && attachments.length > 0) {
          ticket.preview = fileNames(attachments);
        }
        // A reply on a closed ticket waits for the customer again. A note leaves the status alone.
        if (kind === "reply" && ticket.status === "closed" && finish !== "closeTicket") {
          ticket.status = "pending";
          runAutomations("status_changed", ticket);
        }
        if (kind === "reply" && finish === "closeTicket") {
          updateTicketFields(ticket, { status: "closed", askForRating });
        }
        if (kind === "reply" && finish === "endChat" && ticket.chat && ticket.chat.status !== "ended") {
          endLiveChat(ticket, ticket.chat);
        }
        if (kind === "reply") {
          simulateCustomerReply(ticket);
        }
        return message;
      }),
    listDraftTicketIds: () => respond("listDraftTicketIds", () => [...replyDrafts.keys()]),
    getReplyDraft: (ticketId) => respond("getReplyDraft", () => replyDrafts.get(ticketId) ?? null),
    saveReplyDraft: (ticketId, { kind, body }) =>
      respond("saveReplyDraft", () => {
        const ticket = findTicket(ticketId);
        checkNotMerged(ticket);
        checkNotTrashed(ticket);
        if (body.trim() === "") {
          replyDrafts.delete(ticketId);
          return null;
        }
        const draft: ReplyDraft = { kind, body, updatedAt: new Date().toISOString() };
        replyDrafts.set(ticketId, draft);
        return draft;
      }),
    draftAiReply: (ticketId) =>
      respond("draftAiReply", () => {
        const ticket = findTicket(ticketId);
        return `Hi ${firstName(ticket.customerName)},\n\nThanks for the details. I've checked this against our docs and recent releases. Could you tell me which browser you're using and the Basecamp page where it happens? If Chrome hasn't loaded our latest extension update yet, quitting and reopening it should fix it.\n\nI'll stay on this until it's sorted.`;
      }),

    startConversation: (input) => respond("startConversation", () => presentTicket(startConversation(input))),

    // ---------- Live chat ----------
    acceptChat: (ticketId) =>
      respond("acceptChat", () => {
        const ticket = findTicket(ticketId);
        const chat = chatOf(ticket);
        if (chat.status !== "waiting") {
          throw new ApiError("Someone has already joined this chat.", 409);
        }
        const me = currentAgent();
        ticket.assignee = { kind: "agent", agentId: me.id };
        chat.status = "active";
        chat.waitingSince = null;
        appendMessage(ticket, { kind: "event", authorId: me.id, authorName: me.name, body: "", event: "joined" });
        return presentTicket(ticket);
      }),
    endChat: (ticketId) =>
      respond("endChat", () => {
        const ticket = findTicket(ticketId);
        const chat = chatOf(ticket);
        if (chat.status === "ended") {
          throw new ApiError("This chat has already ended.", 409);
        }
        endLiveChat(ticket, chat);
        return presentTicket(ticket);
      }),
    subscribeToLiveEvents: subscribe,
    subscribeTicketPresence,
    reportTicketPresence,

    // ---------- Notifications ----------
    listNotifications: () => respond("listNotifications", notificationsNewestFirst),
    markTicketRead: (ticketId) =>
      respond("markTicketRead", () => {
        findTicket(ticketId).unread = false;
        markReadForTicket(ticketId);
      }),
    markAllNotificationsRead: () => respond("markAllNotificationsRead", markAllRead),
    // Every ticket the mock has is in the one workspace, so one it can't find is nowhere else either.
    enterTicketWorkspace: () => respond("enterTicketWorkspace", () => notFound("ticket")),
    // The demo has no server to push from, so push is never on for a device here.
    getPushPublicKey: () =>
      respond("getPushPublicKey", () => {
        throw new ApiError(PUSH_NEEDS_SERVER, 501);
      }),
    listPushDevices: () => respond("listPushDevices", () => []),
    registerPushDevice: () =>
      respond("registerPushDevice", () => {
        throw new ApiError(PUSH_NEEDS_SERVER, 501);
      }),
    removePushDevice: () => respond("removePushDevice", () => undefined),
    testPushDevice: () =>
      respond("testPushDevice", () => {
        throw new ApiError(PUSH_NEEDS_SERVER, 501);
      }),

    // ---------- Saved replies ----------
    listSavedReplies: () => respond("listSavedReplies", () => notTrashed(store.savedReplies)),
    saveSavedReply: ({ id, name, body }) =>
      respond("saveSavedReply", () => {
        if (id) {
          const existing = store.savedReplies.find((savedReply) => savedReply.id === id) ?? notFound("saved reply");
          existing.name = name;
          existing.body = body;
          return existing;
        }
        const reply = { id: newId("sr"), name, body, usageCount: 0, trashedAt: null };
        store.savedReplies = [...store.savedReplies, reply];
        return reply;
      }),

    // ---------- Customers ----------
    listCustomers: (search, offset) =>
      respond("listCustomers", () => {
        const needle = search.trim().toLowerCase();
        const matching = notTrashed(store.customers)
          .filter((customer) => [customer.name, customer.email, customer.company ?? ""].join(" ").toLowerCase().includes(needle))
          .sort((a, b) => a.name.localeCompare(b.name));
        return pageOf(matching, dashboardPage(offset));
      }),
    getCustomer: (customerId) => respond("getCustomer", () => store.customers.find((customer) => customer.id === customerId) ?? notFound("customer")),
    listCustomerTickets: (customerId) =>
      respond("listCustomerTickets", () =>
        visibleTickets()
          .filter((ticket) => ticket.customerId === customerId)
          .sort(newestFirst)
          .map(summarise),
      ),

    // ---------- Knowledge base ----------
    listKbCategories: () =>
      respond("listKbCategories", () => store.kbCategories.map((category) => ({ ...category, articleCount: articlesIn(category.id).length }))),
    createKbCategory: (input) =>
      respond("createKbCategory", () => {
        const name = input.name.trim();
        const category: KbCategory = {
          id: newId("kc"),
          name,
          slug: mockCategorySlug(name, null),
          description: input.description.trim(),
          icon: input.icon,
          articleCount: 0,
        };
        store.kbCategories = [...store.kbCategories, category];
        return category;
      }),
    updateKbCategory: (categoryId, input) =>
      respond("updateKbCategory", () => {
        const existing = store.kbCategories.find((category) => category.id === categoryId) ?? notFound("category");
        const name = input.name.trim();
        Object.assign(existing, { name, slug: mockCategorySlug(name, categoryId), description: input.description.trim(), icon: input.icon });
        return { ...existing, articleCount: articlesIn(categoryId).length };
      }),
    reorderKbCategories: (categoryIds) =>
      respond("reorderKbCategories", () => {
        const reordered: KbCategory[] = [];
        for (const categoryId of categoryIds) {
          reordered.push(store.kbCategories.find((category) => category.id === categoryId) ?? notFound("category"));
        }
        if (reordered.length !== store.kbCategories.length) {
          throw new ApiError("The categories changed while you were ordering them. Reload the page and try again.", 409);
        }
        store.kbCategories = reordered;
        return reordered.map((category) => ({ ...category, articleCount: articlesIn(category.id).length }));
      }),
    deleteKbCategory: (categoryId) =>
      respond("deleteKbCategory", () => {
        if (!store.kbCategories.some((category) => category.id === categoryId)) {
          notFound("category");
        }
        // Articles in Trash count too: they would have no category to come back to.
        if (store.kbArticles.some((article) => article.categoryId === categoryId)) {
          throw new ApiError("This category still has articles, counting any in Trash. Move them to another category or delete them from Trash first.", 409);
        }
        store.kbCategories = store.kbCategories.filter((category) => category.id !== categoryId);
        forgetPublicCategory(categoryId);
      }),
    listKbArticles: (categoryId) =>
      respond("listKbArticles", () =>
        categoryId ? articlesIn(categoryId) : notTrashed(store.kbArticles).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
      ),
    reorderKbArticles: (categoryId, articleIds) =>
      respond("reorderKbArticles", () => {
        const articles = articlesIn(categoryId);
        const reordered = inIdOrder(articles, articleIds);
        if (reordered.length !== articles.length) {
          throw new ApiError("The articles in this category changed while you were ordering them. Reload the page and try again.", 409);
        }
        reordered.forEach((article, position) => {
          article.position = position;
        });
        return articlesIn(categoryId);
      }),
    getKbArticle: (articleId) => respond("getKbArticle", () => store.kbArticles.find((article) => article.id === articleId) ?? notFound("article")),
    saveKbArticle: (input) =>
      respond("saveKbArticle", () => {
        if (!store.kbCategories.some((category) => category.id === input.categoryId)) {
          notFound("category");
        }
        const slug = articleSlug(input.title, otherArticleSlugs(input.id));
        const updatedAt = new Date().toISOString();
        if (input.id) {
          const existing = store.kbArticles.find((article) => article.id === input.id) ?? notFound("article");
          const position = input.categoryId === existing.categoryId ? existing.position : lastPlaceInCategory(input.categoryId);
          Object.assign(existing, input, { position, slug, updatedAt });
          return existing;
        }
        const article: KbArticle = {
          id: newId("ka"),
          categoryId: input.categoryId,
          title: input.title,
          body: input.body,
          status: input.status,
          position: lastPlaceInCategory(input.categoryId),
          slug,
          updatedAt,
          views: 0,
          helpfulVotes: { helpful: 0, notHelpful: 0 },
          authorName: data.authorNameFor(data.currentAgentId),
          trashedAt: null,
        };
        store.kbArticles = [article, ...store.kbArticles];
        return article;
      }),
    uploadImage: async (file) => {
      // The mock keeps the image in the page as a data URL; the Worker will store it in R2.
      const url = await readAsDataUrl(file);
      return respond("uploadImage", () => {
        if (!isUploadableImageType(file.type)) {
          throw new ApiError("That file isn't an image we accept. Upload a PNG, JPG, GIF or WebP.", 415);
        }
        return { url };
      });
    },

    // ---------- Attachments ----------
    uploadAttachment,
    readAttachment,
    readOriginalEmail: (messageId) =>
      respond("readOriginalEmail", () => {
        for (const ticket of store.tickets) {
          const message = ticket.messages.find((candidate) => candidate.id === messageId);
          if (message) {
            return { html: null, text: message.body };
          }
        }
        throw new ApiError("We couldn't find that email.", 404);
      }),

    // ---------- Help centre settings ----------
    getHelpCentreSettings: () => respond("getHelpCentreSettings", helpCentreSettings),
    saveHelpCentreSettings: (changes) => respond("saveHelpCentreSettings", () => saveHelpCentreSettings(changes)),
    createHelpCentrePreview: () => respond("createHelpCentrePreview", helpCentrePreview),

    // ---------- Website widget ----------
    getWidgetSettings: () => respond("getWidgetSettings", () => withScriptUrl(store.widgetSettings)),
    saveWidgetSettings: (changes) =>
      respond("saveWidgetSettings", () => {
        store.widgetSettings = { ...store.widgetSettings, ...changes };
        return withScriptUrl(store.widgetSettings);
      }),
    listWidgetSites: () => respond("listWidgetSites", listWidgetSites),
    allowWidgetSite: (hostname) => respond("allowWidgetSite", () => allowWidgetSite(hostname)),

    // ---------- Satisfaction ratings ----------
    getSatisfactionSettings: () => respond("getSatisfactionSettings", getSatisfactionSettings),
    saveSatisfactionSettings: (changes) => respond("saveSatisfactionSettings", () => saveSatisfactionSettings(changes)),
    listCustomerRatings: (customerId) => respond("listCustomerRatings", () => listCustomerRatings(customerId)),
    // ---------- Business hours and automations ----------
    getBusinessHours: () => respond("getBusinessHours", () => automationStore.businessHours),
    saveBusinessHours: (changes) => respond("saveBusinessHours", () => saveBusinessHours(changes)),
    listAutomationRules: () => respond("listAutomationRules", listRules),
    saveAutomationRule: (input) => respond("saveAutomationRule", () => saveRule(input)),
    reorderAutomationRules: (ruleIds) => respond("reorderAutomationRules", () => reorderRules(ruleIds)),
    getAutoClose: () => respond("getAutoClose", () => automationStore.autoClose),
    saveAutoClose: (changes) => respond("saveAutoClose", () => saveAutoClose(changes)),

    // ---------- AI teammate ----------
    getAiSettings: () => respond("getAiSettings", () => store.aiSettings),
    saveAiSettings: ({ apiKey, removeApiKey, ...changes }) =>
      respond("saveAiSettings", () => {
        let keyHint = store.aiSettings.keyHint;
        if (removeApiKey) {
          keyHint = null;
        } else if (apiKey) {
          keyHint = apiKey.slice(-4);
        }
        store.aiSettings = { ...store.aiSettings, ...changes, keyHint };
        return store.aiSettings;
      }),

    // ---------- Stores ----------
    getCustomerPurchases: (customerId, refresh) => respond("getCustomerPurchases", () => stores.getCustomerPurchases(customerId, refresh)),
    // The example's store sells plans without licence keys (store-fixtures.ts), so there is never a licence to find.
    getLicenceSites: () => respond("getLicenceSites", () => notFound("licence")),
    copyLicenceKey: () => respond("copyLicenceKey", () => notFound("licence")),
    removeLicenceSite: () => respond("removeLicenceSite", () => notFound("licence")),
    extendLicence: () => respond("extendLicence", () => notFound("licence")),
    replaceLicenceKey: () => respond("replaceLicenceKey", () => notFound("licence")),
    saveLicenceActions: (allowed) => respond("saveLicenceActions", () => stores.saveLicenceActions(allowed)),
    getFluentCartSettings: () => respond("getFluentCartSettings", () => store.fluentCart),
    saveFluentCartSettings: (input) => respond("saveFluentCartSettings", () => stores.saveFluentCartSettings(input)),
    startFluentCartApproval: (storeUrl) => respond("startFluentCartApproval", () => stores.startFluentCartApproval(storeUrl)),
    testFluentCartConnection: () => respond("testFluentCartConnection", stores.testFluentCartConnection),
    disconnectFluentCart: () => respond("disconnectFluentCart", stores.disconnectFluentCart),

    // ---------- Search ----------
    search: (query) =>
      respond("search", () =>
        searchEverything(
          {
            tickets: visibleTickets(),
            customers: notTrashed(store.customers),
            kbArticles: notTrashed(store.kbArticles),
            kbCategories: store.kbCategories,
            savedReplies: notTrashed(store.savedReplies),
            agents: notTrashed(store.agents),
          },
          query,
        ),
      ),

    // ---------- Trash ----------
    moveToTrash: (kind, id) => respond("moveToTrash", () => moveToTrash(kind, id)),
    restoreFromTrash: (kind, id) => respond("restoreFromTrash", () => restoreFromTrash(kind, id)),
    deleteForever: (kind, id) => respond("deleteForever", () => deleteForever(kind, id)),
    listTrash: <Kind extends TrashKind>(kind: Kind) => respond("listTrash", () => listTrash(kind)),
    restoreAllFromTrash: (kind) => respond("restoreAllFromTrash", () => restoreAllFromTrash(kind)),

    // ---------- API keys and MCP ----------
    listApiKeys: () => respond("listApiKeys", () => store.apiKeys),
    createApiKey: (name) =>
      respond("createApiKey", () => {
        const random = crypto.randomUUID().replace(/-/g, "");
        const secret = `es_live_${random}`;
        const apiKey = { id: newId("key"), name, prefix: secret.slice(0, 12), createdAt: new Date().toISOString(), lastUsedAt: null };
        store.apiKeys = [...store.apiKeys, apiKey];
        return { apiKey, secret };
      }),
    revokeApiKey: (apiKeyId) =>
      respond("revokeApiKey", () => {
        store.apiKeys = store.apiKeys.filter((apiKey) => apiKey.id !== apiKeyId);
      }),
    getMcpServerUrl: () => respond("getMcpServerUrl", () => data.mcpServerUrl),
    listMcpConnections: () => respond("listMcpConnections", () => store.mcpConnections),
    revokeMcpConnection: (connectionId) =>
      respond("revokeMcpConnection", () => {
        store.mcpConnections = store.mcpConnections.filter((connection) => connection.id !== connectionId);
      }),
    // The connect page: an app's MCP sign-in (mcp-consent.ts).
    getMcpConsent: (request) => respond("getMcpConsent", () => getMcpConsent(request)),
    allowMcpConsent: ({ handle }) => respond("allowMcpConsent", () => allowMcpConsent(handle)),
    denyMcpConsent: (handle) => respond("denyMcpConsent", () => denyMcpConsent(handle)),
    getSiteConnection: (returnUrl) => respond("getSiteConnection", () => getSiteConnection(returnUrl)),
    allowSiteConnection: ({ returnUrl }) => respond("allowSiteConnection", () => allowSiteConnection(returnUrl)),
    openSiteWorkspace: (workspaceKey) => respond("openSiteWorkspace", () => openSiteWorkspace(workspaceKey)),

    // ---------- Account: password reset and invites ----------
    requestPasswordReset: (email) => respond("requestPasswordReset", () => requestPasswordReset(email)),
    getPasswordResetLink: (token) => respond("getPasswordResetLink", () => getPasswordResetLink(token)),
    resetPassword: ({ token, password }) => respond("resetPassword", () => resetPassword(token, password)),
    getInvite: (token) => respond("getInvite", () => getInvite(token)),
    acceptInvite: (token, input) => respond("acceptInvite", () => acceptInvite(token, input)),

    // ---------- First-run setup of a self-hosted install ----------
    getInstallStatus: () => respond("getInstallStatus", installStatus),
    setUpInstall: (input) => respond("setUpInstall", () => setUpInstall(input)),

    // ---------- Webhooks ----------
    listWebhookEndpoints: () => respond("listWebhookEndpoints", webhooks.listWebhookEndpoints),
    createWebhookEndpoint: ({ url, events }) => respond("createWebhookEndpoint", () => webhooks.createWebhookEndpoint(url, events)),
    updateWebhookEndpoint: (endpointId, { url, events }) => respond("updateWebhookEndpoint", () => webhooks.updateWebhookEndpoint(endpointId, url, events)),
    setWebhookEndpointEnabled: (endpointId, enabled) => respond("setWebhookEndpointEnabled", () => webhooks.setWebhookEndpointEnabled(endpointId, enabled)),
    rollWebhookSecret: (endpointId) => respond("rollWebhookSecret", () => webhooks.rollWebhookSecret(endpointId)),
    sendWebhookTestEvent: (endpointId) => respond("sendWebhookTestEvent", () => webhooks.sendWebhookTestEvent(endpointId)),
    listWebhookDeliveries: (endpointId) => respond("listWebhookDeliveries", () => webhooks.listWebhookDeliveries(endpointId)),
    resendWebhookDelivery: (deliveryId) => respond("resendWebhookDelivery", () => webhooks.resendWebhookDelivery(deliveryId)),
    // ---------- Export data ----------
    listDataExports: () => respond("listDataExports", dataExports.listDataExports),
    startDataExport: async () => {
      const prepared = await dataExports.prepareDataExport();
      return respond("startDataExport", () => dataExports.startDataExport(prepared));
    },
    // ---------- Setup checklist ----------
    getSetupChecklist: () => respond("getSetupChecklist", setupChecklist),
    setSetupChecklistDismissed: (dismissed) => respond("setSetupChecklistDismissed", () => setSetupChecklistDismissed(dismissed)),
  };
}
