import type { Agent, AgentAvailability, AgentPreferences, ChatEvent, Id, Message, MessageKind, Ticket } from "../../../shared/types";
import { ApiError } from "../client";
import * as data from "./fixtures";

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

function readSaved(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    // Unreadable or blocked storage: start from the demo default.
    return null;
  }
}

function writeSaved(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Blocked storage only means the choice resets on reload.
  }
}

function loadSavedPreferences(): AgentPreferences {
  const raw = readSaved(PREFERENCES_KEY);
  if (!raw) {
    return { ...data.preferences };
  }
  try {
    return { ...data.preferences, ...(JSON.parse(raw) as Partial<AgentPreferences>) };
  } catch {
    return { ...data.preferences };
  }
}

export function rememberPreferences(preferences: AgentPreferences): void {
  writeSaved(PREFERENCES_KEY, JSON.stringify(preferences));
}

/** The team, with the signed-in agent's saved availability applied. */
function loadAgents(): Agent[] {
  const saved = readSaved(AVAILABILITY_KEY);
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
  writeSaved(AVAILABILITY_KEY, availability);
}

export const store = {
  workspace: { ...data.workspace },
  agents: loadAgents(),
  teams: structuredClone(data.teams),
  mailboxes: [...data.mailboxes],
  tags: [...data.tags],
  tickets: [...data.tickets],
  customers: [...data.customers],
  savedReplies: [...data.savedReplies],
  kbCategories: [...data.kbCategories],
  kbArticles: [...data.kbArticles],
  aiSettings: { ...data.aiSettings },
  widgetSettings: { ...data.widgetSettings },
  preferences: loadSavedPreferences(),
  apiKeys: [...data.apiKeys],
  mcpConnections: [...data.mcpConnections],
};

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

export function currentAgent(): Agent {
  return store.agents.find((a) => a.id === data.currentAgentId) ?? notFound("agent");
}

interface NewMessage {
  kind: MessageKind;
  authorId: Id;
  authorName: string;
  body: string;
  event: ChatEvent | null;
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
    createdAt: new Date().toISOString(),
    attachments: [],
  };
  ticket.messages = [...ticket.messages, message];
  ticket.messageCount = ticket.messages.length;
  if (input.kind === "reply" || input.kind === "customer") {
    ticket.preview = data.firstLine(input.body);
    ticket.lastMessageAt = message.createdAt;
  }
  return message;
}
