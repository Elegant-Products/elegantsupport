import type { Agent, InboxView, KbArticle, LiveChat, Ticket, TicketSummary } from "../../../shared/types";
import { ApiError, type ApiClient } from "../client";
import * as data from "./fixtures";
import { failingMethods } from "./simulate";
import { searchEverything } from "./search";
import { appendMessage, currentAgent, findTicket, newId, notFound, rememberAvailability, rememberPreferences, store } from "./store";
import { simulateCustomerReply, subscribe } from "./live-chat";
import { deleteTeam, removeFromAllTeams, saveTeam } from "./teams";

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

function wait(): Promise<void> {
  const ms = 250 + Math.random() * 450;
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Waits like a network call, then fails if the method is in ?fail=… */
async function respond<T>(method: string, produce: () => T): Promise<T> {
  await wait();
  if (failingMethods().has(method)) {
    throw new ApiError("We couldn't reach the server. Check your connection and try again.", 503);
  }
  // Copy so screens never mutate the store by accident.
  return structuredClone(produce());
}

function summarise(ticket: Ticket): TicketSummary {
  const { messages, ...summary } = ticket;
  void messages;
  return summary;
}

function isOpenChat(ticket: Ticket): boolean {
  return ticket.status !== "closed" && ticket.chat !== null && ticket.chat.status !== "ended";
}

function matchesView(ticket: Ticket, view: InboxView): boolean {
  switch (view) {
    case "unassigned":
      return ticket.status !== "closed" && ticket.assignee.kind === "none";
    case "chats":
      return isOpenChat(ticket);
    case "mine":
      return ticket.status !== "closed" && ticket.assignee.kind === "agent" && ticket.assignee.agentId === data.currentAgentId;
    case "ai":
      return ticket.status !== "closed" && ticket.assignee.kind === "ai";
    case "pending":
      return ticket.status === "pending";
    case "closed":
      return ticket.status === "closed";
    default:
      return ticket.status !== "closed";
  }
}

function matchesSearch(ticket: Ticket, search: string): boolean {
  const needle = search.trim().toLowerCase();
  if (needle === "") {
    return true;
  }
  const haystack = [ticket.subject, ticket.customerName, `#${ticket.number}`, ...ticket.messages.map((m) => m.body)].join(" ").toLowerCase();
  return haystack.includes(needle);
}

function newestFirst(a: { lastMessageAt: string }, b: { lastMessageAt: string }): number {
  return b.lastMessageAt.localeCompare(a.lastMessageAt);
}

function waitingSince(ticket: Ticket): string | null {
  if (ticket.chat && ticket.chat.status === "waiting") {
    return ticket.chat.waitingSince;
  }
  return null;
}

/** Live chats: waiting ones first, longest wait first, then the rest newest first. */
function chatQueueOrder(a: Ticket, b: Ticket): number {
  const aWaiting = waitingSince(a);
  const bWaiting = waitingSince(b);
  if (aWaiting !== null && bWaiting !== null) {
    return aWaiting.localeCompare(bWaiting);
  }
  if (aWaiting !== null) {
    return -1;
  }
  if (bWaiting !== null) {
    return 1;
  }
  return newestFirst(a, b);
}

function orderFor(view: InboxView): (a: Ticket, b: Ticket) => number {
  if (view === "chats") {
    return chatQueueOrder;
  }
  return newestFirst;
}

function chatOf(ticket: Ticket): LiveChat {
  if (!ticket.chat) {
    throw new ApiError("This ticket isn't a live chat.", 400);
  }
  return ticket.chat;
}

export function createMockApi(): ApiClient {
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
        const agent = store.agents.find((a) => a.email.toLowerCase() === email.trim().toLowerCase());
        // Demo rule: any known teammate's email works with any password of 8 or more characters.
        if (!agent || password.length < 8) {
          throw new ApiError("That email and password don't match. Check them and try again.", 401);
        }
        return agent;
      }),
    getPreferences: () => respond("getPreferences", () => store.preferences),
    savePreferences: (preferences) =>
      respond("savePreferences", () => {
        store.preferences = { ...preferences };
        rememberPreferences(store.preferences);
        return store.preferences;
      }),
    listAgents: () => respond("listAgents", () => store.agents),
    inviteAgent: ({ email, role }) =>
      respond("inviteAgent", () => {
        if (store.agents.some((a) => a.email.toLowerCase() === email.toLowerCase())) {
          throw new ApiError(`${email} is already on your team.`, 409);
        }
        const agent: Agent = {
          id: newId("ag"),
          name: email.split("@")[0],
          email,
          role,
          status: "invited",
          availability: "away",
          avatarUrl: null,
          teamIds: [],
          stats: { avgFirstResponseMinutes: null, chatsHandled: 0 },
        };
        store.agents = [...store.agents, agent];
        return agent;
      }),
    updateAgentRole: (agentId, role) =>
      respond("updateAgentRole", () => {
        const agent = store.agents.find((a) => a.id === agentId) ?? notFound("teammate");
        agent.role = role;
        return agent;
      }),
    removeAgent: (agentId) =>
      respond("removeAgent", () => {
        store.agents = store.agents.filter((a) => a.id !== agentId);
        removeFromAllTeams(agentId);
      }),

    // ---------- Teams ----------
    listTeams: () => respond("listTeams", () => store.teams),
    saveTeam: (input) => respond("saveTeam", () => saveTeam(input)),
    deleteTeam: (teamId) => respond("deleteTeam", () => deleteTeam(teamId)),

    // ---------- Mailboxes and tags ----------
    listMailboxes: () => respond("listMailboxes", () => store.mailboxes),
    createMailbox: ({ name, supportAddress }) =>
      respond("createMailbox", () => {
        const slug = supportAddress
          .split("@")[0]
          .replace(/[^a-z0-9]/gi, "")
          .toLowerCase();
        const mailbox = {
          id: newId("mb"),
          name,
          supportAddress,
          forwardingAddress: `lumen-${slug}@inbound.elegantsupport.ai`,
          forwardingVerified: false,
          outboundStatus: "not_configured" as const,
        };
        store.mailboxes = [...store.mailboxes, mailbox];
        return mailbox;
      }),
    listTags: () => respond("listTags", () => store.tags),
    createTag: ({ name, color }) =>
      respond("createTag", () => {
        const tag = { id: newId("tg"), name, color };
        store.tags = [...store.tags, tag];
        return tag;
      }),
    deleteTag: (tagId) =>
      respond("deleteTag", () => {
        store.tags = store.tags.filter((t) => t.id !== tagId);
        for (const ticket of store.tickets) {
          ticket.tagIds = ticket.tagIds.filter((id) => id !== tagId);
        }
      }),

    // ---------- Tickets ----------
    getInboxCounts: () =>
      respond("getInboxCounts", () => ({
        unassigned: store.tickets.filter((t) => matchesView(t, "unassigned")).length,
        chats: store.tickets.filter((t) => matchesView(t, "chats")).length,
        mine: store.tickets.filter((t) => matchesView(t, "mine")).length,
        ai: store.tickets.filter((t) => matchesView(t, "ai")).length,
        all: store.tickets.filter((t) => matchesView(t, "all")).length,
        pending: store.tickets.filter((t) => matchesView(t, "pending")).length,
      })),
    listTickets: (filter) =>
      respond("listTickets", () =>
        store.tickets
          .filter((t) => matchesView(t, filter.view))
          .filter((t) => (filter.mailboxId ? t.mailboxId === filter.mailboxId : true))
          .filter((t) => (filter.tagId ? t.tagIds.includes(filter.tagId) : true))
          .filter((t) => matchesSearch(t, filter.search ?? ""))
          .sort(orderFor(filter.view))
          .map(summarise),
      ),
    getTicket: (ticketId) =>
      respond("getTicket", () => {
        const ticket = findTicket(ticketId);
        ticket.unread = false;
        return ticket;
      }),
    updateTicket: (ticketId, patch) =>
      respond("updateTicket", () => {
        const ticket = findTicket(ticketId);
        Object.assign(ticket, patch);
        return ticket;
      }),
    addMessage: (ticketId, { kind, body }) =>
      respond("addMessage", () => {
        const ticket = findTicket(ticketId);
        const me = currentAgent();
        const message = appendMessage(ticket, { kind, authorId: me.id, authorName: me.name, body, event: null });
        if (kind === "reply") {
          simulateCustomerReply(ticket);
        }
        return message;
      }),
    draftAiReply: (ticketId) =>
      respond("draftAiReply", () => {
        const ticket = findTicket(ticketId);
        const firstName = ticket.customerName.split(" ")[0];
        return `Hi ${firstName},\n\nThanks for the details. I've checked this against our docs and recent releases. Could you confirm which version of the plugin you're running? If it's older than 4.1.2, updating should fix it.\n\nI'll stay on this until it's sorted.`;
      }),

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
        return ticket;
      }),
    endChat: (ticketId) =>
      respond("endChat", () => {
        const ticket = findTicket(ticketId);
        const chat = chatOf(ticket);
        if (chat.status === "ended") {
          throw new ApiError("This chat has already ended.", 409);
        }
        const me = currentAgent();
        chat.status = "ended";
        chat.waitingSince = null;
        chat.customerOnline = false;
        chat.customerTyping = false;
        appendMessage(ticket, { kind: "event", authorId: me.id, authorName: me.name, body: "", event: "ended" });
        return ticket;
      }),
    subscribeToLiveEvents: subscribe,

    // ---------- Saved replies ----------
    listSavedReplies: () => respond("listSavedReplies", () => store.savedReplies),
    saveSavedReply: ({ id, name, body }) =>
      respond("saveSavedReply", () => {
        if (id) {
          const existing = store.savedReplies.find((r) => r.id === id) ?? notFound("saved reply");
          existing.name = name;
          existing.body = body;
          return existing;
        }
        const reply = { id: newId("sr"), name, body, usageCount: 0 };
        store.savedReplies = [...store.savedReplies, reply];
        return reply;
      }),
    deleteSavedReply: (savedReplyId) =>
      respond("deleteSavedReply", () => {
        store.savedReplies = store.savedReplies.filter((r) => r.id !== savedReplyId);
      }),

    // ---------- Customers ----------
    listCustomers: (search) =>
      respond("listCustomers", () => {
        const needle = search.trim().toLowerCase();
        return store.customers.filter((c) => [c.name, c.email, c.company ?? ""].join(" ").toLowerCase().includes(needle));
      }),
    getCustomer: (customerId) => respond("getCustomer", () => store.customers.find((c) => c.id === customerId) ?? notFound("customer")),
    listCustomerTickets: (customerId) =>
      respond("listCustomerTickets", () =>
        store.tickets
          .filter((t) => t.customerId === customerId)
          .sort(newestFirst)
          .map(summarise),
      ),

    // ---------- Knowledge base ----------
    listKbCategories: () =>
      respond("listKbCategories", () => store.kbCategories.map((c) => ({ ...c, articleCount: store.kbArticles.filter((a) => a.categoryId === c.id).length }))),
    listKbArticles: (categoryId) =>
      respond("listKbArticles", () =>
        store.kbArticles.filter((a) => (categoryId ? a.categoryId === categoryId : true)).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
      ),
    getKbArticle: (articleId) => respond("getKbArticle", () => store.kbArticles.find((a) => a.id === articleId) ?? notFound("article")),
    saveKbArticle: (input) =>
      respond("saveKbArticle", () => {
        const slug = input.title
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")
          .replace(/^-|-$/g, "");
        const updatedAt = new Date().toISOString();
        if (input.id) {
          const existing = store.kbArticles.find((a) => a.id === input.id) ?? notFound("article");
          Object.assign(existing, input, { slug, updatedAt });
          return existing;
        }
        const article: KbArticle = {
          id: newId("ka"),
          categoryId: input.categoryId,
          title: input.title,
          body: input.body,
          status: input.status,
          slug,
          updatedAt,
          views: 0,
          authorName: data.authorNameFor(data.currentAgentId),
        };
        store.kbArticles = [article, ...store.kbArticles];
        return article;
      }),
    uploadImage: async (file) => {
      // The mock keeps the image in the page as a data URL; the Worker will store it in R2.
      const url = await readAsDataUrl(file);
      return respond("uploadImage", () => {
        if (!file.type.startsWith("image/")) {
          throw new ApiError("That file isn't an image. Upload a PNG, JPG, GIF or WebP.", 415);
        }
        return { url };
      });
    },
    deleteKbArticle: (articleId) =>
      respond("deleteKbArticle", () => {
        store.kbArticles = store.kbArticles.filter((a) => a.id !== articleId);
      }),

    // ---------- Website widget ----------
    getWidgetSettings: () => respond("getWidgetSettings", () => store.widgetSettings),
    saveWidgetSettings: (settings) =>
      respond("saveWidgetSettings", () => {
        store.widgetSettings = { ...settings, embedKey: store.widgetSettings.embedKey };
        return store.widgetSettings;
      }),

    // ---------- AI teammate ----------
    getAiSettings: () => respond("getAiSettings", () => store.aiSettings),
    saveAiSettings: ({ apiKey, ...settings }) =>
      respond("saveAiSettings", () => {
        const keyHint = apiKey ? apiKey.slice(-4) : store.aiSettings.keyHint;
        store.aiSettings = { ...settings, keyHint };
        return store.aiSettings;
      }),

    // ---------- Search ----------
    search: (query) => respond("search", () => searchEverything(store, query)),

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
        store.apiKeys = store.apiKeys.filter((k) => k.id !== apiKeyId);
      }),
    getMcpServerUrl: () => respond("getMcpServerUrl", () => data.mcpServerUrl),
    listMcpConnections: () => respond("listMcpConnections", () => store.mcpConnections),
    revokeMcpConnection: (connectionId) =>
      respond("revokeMcpConnection", () => {
        store.mcpConnections = store.mcpConnections.filter((c) => c.id !== connectionId);
      }),
  };
}
