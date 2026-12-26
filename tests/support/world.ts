import { env, exports } from "cloudflare:workers";
import { DEFAULT_AGENT_PREFERENCES } from "../../src/shared/agent-preferences";
import { BUILT_IN_ROLES } from "../../src/shared/roles";
import type { Id, LiveChat, TicketPriority, TicketStatus } from "../../src/shared/types";
import { hashPassword } from "../../src/worker/auth/passwords";
import { openDb } from "../../src/worker/db/client";
import { agents, customers, mailboxes, messages, roles, tags, tickets, ticketTags, users, workspaces } from "../../src/worker/db/schema";
import { newId } from "../../src/worker/lib/ids";

/**
 * Test data, built straight into the local D1. Every call makes fresh ids and emails,
 * so tests never collide, whichever order they run in.
 */

export const db = openDb(env.DB);
export const PASSWORD = "correct-horse-42";

const NOW = new Date().toISOString();

/** A workspace with the three built-in roles and one custom role that can only edit the knowledge base. */
export async function addWorkspace(name = "Test workspace"): Promise<Id> {
  const workspaceId = newId("ws");
  await db.insert(workspaces).values({ id: workspaceId, name, defaultLanguage: "en", timezone: "Europe/London", brandColor: "#2563a8", createdAt: NOW });
  for (const role of BUILT_IN_ROLES) {
    await db.insert(roles).values({ ...role, workspaceId, builtIn: true, trashedAt: null });
  }
  await db
    .insert(roles)
    .values({ workspaceId, id: "writers", name: "Writers", description: "", permissions: ["editKnowledgeBase"], builtIn: false, trashedAt: null });
  return workspaceId;
}

export interface TestAgent {
  agentId: Id;
  userId: Id;
  workspaceId: Id;
  name: string;
  email: string;
}

interface AgentOptions {
  roleId?: string;
  trashed?: boolean;
}

/** Puts someone in a workspace. Their agent id there. */
async function addMembership(userId: Id, workspaceId: Id, options: AgentOptions): Promise<Id> {
  const agentId = newId("ag");
  await db.insert(agents).values({
    id: agentId,
    workspaceId,
    userId,
    roleId: options.roleId ?? "agent",
    status: "active",
    availability: "online",
    signature: "",
    preferences: DEFAULT_AGENT_PREFERENCES,
    setupChecklistDismissed: false,
    createdAt: NOW,
    trashedAt: options.trashed ? NOW : null,
  });
  return agentId;
}

export async function addAgent(workspaceId: Id, options: AgentOptions = {}): Promise<TestAgent> {
  const userId = newId("us");
  const email = `${userId}@example.com`;
  const name = `Agent ${userId.slice(-4)}`;
  await db
    .insert(users)
    .values({ id: userId, email, name, jobTitle: "", avatarUrl: null, pendingEmail: null, passwordHash: await hashPassword(PASSWORD), createdAt: NOW });
  const agentId = await addMembership(userId, workspaceId, options);
  return { agentId, userId, workspaceId, name, email };
}

/** The same person in another workspace too. */
export async function joinWorkspace(person: TestAgent, workspaceId: Id, roleId = "agent"): Promise<TestAgent> {
  const agentId = await addMembership(person.userId, workspaceId, { roleId });
  return { ...person, agentId, workspaceId };
}

export async function addTag(workspaceId: Id, trashed = false): Promise<Id> {
  const tagId = newId("tg");
  await db.insert(tags).values({ id: tagId, workspaceId, name: tagId, color: "blue", trashedAt: trashed ? NOW : null });
  return tagId;
}

interface TicketOptions {
  status?: TicketStatus;
  priority?: TicketPriority;
  assigneeAgentId?: Id;
  chat?: LiveChat["status"];
  snoozedUntil?: string;
  tagIds?: Id[];
  subject?: string;
  body?: string;
  lastMessageAt?: string;
}

let ticketNumber = 1000;

/** A ticket from a new customer, with one customer message. */
export async function addTicket(workspaceId: Id, options: TicketOptions = {}): Promise<Id> {
  const ticketId = newId("tk");
  const customerId = newId("cu");
  const mailboxId = newId("mb");
  const lastMessageAt = options.lastMessageAt ?? NOW;
  ticketNumber += 1;
  await db
    .insert(customers)
    .values({
      id: customerId,
      workspaceId,
      name: "Marco Rossi",
      email: `${customerId}@example.com`,
      company: null,
      createdAt: NOW,
      lastSeenAt: null,
      trashedAt: null,
    });
  await db
    .insert(mailboxes)
    .values({
      id: mailboxId,
      workspaceId,
      name: "Support",
      supportAddress: "support@example.com",
      forwardingAddress: `${mailboxId}@inbound.example.com`,
      forwardingVerified: true,
      supportAddressConfirmed: false,
      outboundStatus: "verified",
      createdAt: NOW,
    });
  await db.insert(tickets).values({
    id: ticketId,
    workspaceId,
    number: ticketNumber,
    subject: options.subject ?? "Checkout button stays greyed out",
    status: options.status ?? "open",
    priority: options.priority ?? "normal",
    assigneeKind: options.assigneeAgentId ? "agent" : "none",
    assigneeAgentId: options.assigneeAgentId ?? null,
    mailboxId,
    channel: options.chat ? "chat" : "email",
    customerId,
    preview: options.body ?? "Hello",
    lastMessageAt,
    messageCount: 1,
    unread: true,
    chatStatus: options.chat ?? null,
    chatCustomerOnline: options.chat !== undefined && options.chat !== "ended",
    chatWaitingSince: options.chat === "waiting" ? NOW : null,
    chatCustomerTyping: false,
    snoozedUntil: options.snoozedUntil ?? null,
    mergedIntoTicketId: null,
    createdAt: NOW,
    trashedAt: null,
  });
  await db.insert(messages).values({
    id: newId("msg"),
    workspaceId,
    ticketId,
    kind: "customer",
    authorId: customerId,
    authorName: "Marco Rossi",
    body: options.body ?? "Hello",
    event: null,
    eventTicketId: null,
    eventDetail: null,
    ratingScore: null,
    ratingComment: null,
    signature: null,
    createdAt: lastMessageAt,
  });
  for (const tagId of options.tagIds ?? []) {
    await db.insert(ticketTags).values({ workspaceId, ticketId, tagId });
  }
  return ticketId;
}

// ---------- Calling the Worker ----------

const ORIGIN = "https://helpdesk.example.com";

/** Calls the Worker's fetch handler, as the browser would. */
export function callApi(path: string, init: RequestInit = {}): Promise<Response> {
  return exports.default.fetch(new Request(`${ORIGIN}/api${path}`, init));
}

export function jsonRequest(method: string, body: unknown, cookie?: string): RequestInit {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (cookie) {
    headers.Cookie = cookie;
  }
  return { method, headers, body: JSON.stringify(body) };
}

/** The session cookie from a response's Set-Cookie, as a Cookie header value. */
export function sessionCookieFrom(response: Response): string {
  const setCookie = response.headers.get("Set-Cookie") ?? "";
  return setCookie.split(";")[0];
}

export async function signInAs(agent: TestAgent): Promise<string> {
  const response = await callApi("/auth/sign-in", jsonRequest("POST", { email: agent.email, password: PASSWORD }));
  if (response.status !== 200) {
    throw new Error(`Sign-in failed with ${response.status}`);
  }
  return sessionCookieFrom(response);
}

/** A GET as the agent the cookie belongs to. */
export function withCookie(cookie: string): RequestInit {
  return { headers: { Cookie: cookie } };
}
