import type { Agent, AgentAvailability, AgentPreferences, ColorScheme, ConversationEvent, Id, Message, MessageKind, Role, Ticket } from "../../../shared/types";
import { readStored, writeStored } from "../../lib/storage";
import { ApiError } from "../client";
import * as data from "./fixtures";
import { firstLine } from "../../../shared/message-preview";
import { emptyForNewWorkspace, startsAsNewWorkspace } from "./new-workspace";
import { readUrlSwitch } from "./url-switch";
import { applyAppearance } from "../../theme/theme";

/**
 * The mock's in-memory data and the helpers that change it. The API methods
 * (mock-api.ts) and the live chat simulation (live-chat.ts) share it.
 */

/**
 * Appearance and availability are the only things the mock remembers across
 * reloads, so a theme or status picked in the demo doesn't snap back.
 * Everything else resets.
 */
const PREFERENCES_KEY = "es-mock-preferences";
const AVAILABILITY_KEY = "es-mock-availability";

function loadSavedPreferences(): AgentPreferences {
  const raw = readStored(PREFERENCES_KEY);
  if (!raw) {
    return { ...data.preferences };
  }
  try {
    return { ...data.preferences, ...(JSON.parse(raw) as Partial<AgentPreferences>) };
  } catch {
    return { ...data.preferences };
  }
}

/**
 * ?scheme=light or ?scheme=dark starts the demo's agent in those colours, whatever was saved.
 * elegantsupport.ai frames demo pages with ?scheme=light, so they match the light site around
 * them. The tab remembers it, like ?seed=. ?scheme= clears it.
 */
function schemeFromAddress(): ColorScheme | null {
  const asked = readUrlSwitch("scheme", "es-mock-scheme");
  if (asked === "light" || asked === "dark") {
    return asked;
  }
  return null;
}

/**
 * The saved preferences, with the address's colours when it asks for some. Those are painted
 * straight away too: the mock loads before the theme starts, and the preferences arrive a
 * moment after the first paint, which would otherwise show the system's colours first.
 */
function loadStartingPreferences(): AgentPreferences {
  const preferences = loadSavedPreferences();
  const scheme = schemeFromAddress();
  if (scheme !== null) {
    preferences.scheme = scheme;
    applyAppearance(preferences);
  }
  return preferences;
}

export function rememberPreferences(preferences: AgentPreferences): void {
  writeStored(PREFERENCES_KEY, JSON.stringify(preferences));
}

/** The team, with the signed-in agent's saved availability applied. */
function loadAgents(): Agent[] {
  const saved = readStored(AVAILABILITY_KEY);
  const agents: Agent[] = [];
  for (const agent of data.agents) {
    const isMe = agent.id === data.currentAgentId;
    if (isMe && (saved === "online" || saved === "away")) {
      agents.push({ ...structuredClone(agent), availability: saved });
    } else {
      agents.push(structuredClone(agent));
    }
  }
  return agents;
}

export function rememberAvailability(availability: AgentAvailability): void {
  writeStored(AVAILABILITY_KEY, availability);
}

export const store = {
  workspace: { ...data.workspace },
  agents: loadAgents(),
  roles: structuredClone(data.roles),
  teams: structuredClone(data.teams),
  mailboxes: [...data.mailboxes],
  tags: [...data.tags],
  tickets: [...data.tickets],
  customers: [...data.customers],
  savedReplies: [...data.savedReplies],
  kbCategories: [...data.kbCategories],
  kbArticles: [...data.kbArticles],
  aiSettings: { ...data.aiSettings },
  fluentCart: { ...data.fluentCartSettings },
  widgetSettings: { ...data.widgetSettings },
  widgetSites: [...data.widgetSites],
  preferences: loadStartingPreferences(),
  apiKeys: [...data.apiKeys],
  mcpConnections: [...data.mcpConnections],
  notifications: structuredClone(data.notifications),
  profile: { ...data.profile },
  // ---------- Setup checklist ----------
  setupChecklistHiddenBy: [...data.setupChecklistHiddenBy],
};

export type MockStore = typeof store;

// ?seed=new: the mock starts as a brand-new workspace (new-workspace.ts).
if (startsAsNewWorkspace()) {
  emptyForNewWorkspace(store);
}

let idCounter = 1;
export function newId(prefix: string): string {
  idCounter += 1;
  return `${prefix}_${Date.now().toString(36)}${idCounter}`;
}

export function notFound(what: string): never {
  throw new ApiError(`This ${what} doesn't exist or was deleted.`, 404);
}

export function findTicket(ticketId: string): Ticket {
  return store.tickets.find((t) => t.id === ticketId) ?? notFound("ticket");
}

/** The number the next ticket gets: one past the highest so far, Trash included. */
export function nextTicketNumber(): number {
  let highest = 0;
  for (const ticket of store.tickets) {
    highest = Math.max(highest, ticket.number);
  }
  return highest + 1;
}

export function findRole(roleId: string): Role {
  return store.roles.find((role) => role.id === roleId) ?? notFound("role");
}

export function currentAgent(): Agent {
  return store.agents.find((a) => a.id === data.currentAgentId) ?? notFound("agent");
}

interface NewMessage {
  kind: MessageKind;
  authorId: Id;
  authorName: string;
  body: string;
  event: ConversationEvent | null;
}

/** Adds a message to the end of the thread. Replies and customer messages also become the ticket's preview. */
export function appendMessage(ticket: Ticket, input: NewMessage): Message {
  const message: Message = {
    id: newId("msg"),
    ticketId: ticket.id,
    kind: input.kind,
    authorId: input.authorId,
    authorName: input.authorName,
    body: input.body,
    event: input.event,
    eventTicket: null,
    eventDetail: null,
    createdAt: new Date().toISOString(),
    attachments: [],
    rating: null,
    signature: null,
    delivery: null,
    sentBy: null,
    hasOriginalEmail: false,
  };
  ticket.messages = [...ticket.messages, message];
  ticket.messageCount = ticket.messages.length;
  if (input.kind === "reply" || input.kind === "customer") {
    ticket.preview = firstLine(input.body);
    ticket.lastMessageAt = message.createdAt;
  }
  return message;
}
