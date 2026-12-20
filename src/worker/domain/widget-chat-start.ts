import { and, eq, isNull, sql } from "drizzle-orm";
import type { Id, WidgetChatSession, WidgetChatStart, WidgetFieldRule, StoredWidgetSettings } from "../../shared/types";
import { runTogether, type Db } from "../db/client";
import { agents, roles } from "../db/schema";
import { notifyAgent } from "../hooks/realtime";
import { RequestError } from "../lib/errors";
import { newId } from "../lib/ids";
import { createCustomerConversation } from "./customer-conversations";
import { getTicketSummary } from "./ticket-records";
import { checkHuman, checkOrigin, createChatSession, findWidgetByEmbedKey } from "./widget-access";
import { getWidgetChat, MAX_CHAT_MESSAGE_LENGTH } from "./widget-chat";
import { visitorForBrowser } from "./widget-visitors";

/**
 * A customer starts a chat from the website widget: a new chat ticket that waits for
 * a teammate, its customer (found by email, or added), and the session token the
 * widget uses from then on. The ticket belongs to this browser's visitor
 * (widget-visitors.ts), so it shows in their conversations on later visits. Every
 * teammate who can work tickets hears about it.
 */

const MAX_NAME_LENGTH = 100;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
/** The name of a customer who gave neither a name nor an email. */
const ANONYMOUS_NAME = "Website visitor";

/** Who is starting the chat: the page's Origin header, this install's own origin (always allowed), and the caller's IP address. */
export interface ChatStarter {
  origin: string | undefined;
  appOrigin: string;
  ip: string | undefined;
}

/** With spam protection on, Turnstile's token is checked last, so a start refused for another reason doesn't spend it. */
export async function startWidgetChat(env: Env, db: Db, input: WidgetChatStart, starter: ChatStarter, now: Date): Promise<WidgetChatSession> {
  const owner = await findWidgetByEmbedKey(db, input.embedKey, now);
  const { workspaceId, settings } = owner;
  checkOrigin(starter.origin, starter.appOrigin, settings);
  checkLiveChatIsOn(settings);
  const email = checkEmail(input.email, settings.chatEmail);
  const message = checkFirstMessage(input.message);
  if (!(await someoneIsOnline(db, workspaceId))) {
    throw new RequestError(409, "Nobody is online right now. Leave a message and we'll answer by email.");
  }
  const turnstilePassed = await checkHuman(env, db, owner, { turnstileToken: input.turnstileToken, ip: starter.ip });

  const { visitor, token: visitorToken } = await visitorForBrowser(db, workspaceId, input.visitorToken, now);
  const customer = { name: customerName(input.name, email), email: emailOrPlaceholder(email) };
  const conversation = await createCustomerConversation(
    env,
    db,
    workspaceId,
    { channel: "chat", customer, subject: "", body: message, attachmentIds: [], turnstilePassed, widgetVisitorId: visitor.id },
    now,
  );
  const ticketId = conversation.ticketId;
  const session = await createChatSession(db, workspaceId, ticketId, now);
  await runTogether(db, [session.statement]);

  const ticket = await getTicketSummary(db, workspaceId, ticketId);
  await tellAnsweringAgents(env, db, workspaceId, ticketId, conversation.customer.name, ticket.subject);
  return { token: session.token, chat: await getWidgetChat(db, { workspaceId, ticketId }), visitorToken };
}

/**
 * Without an email the customer still needs an address of their own, so they get one
 * in the reserved .invalid domain, which never receives mail.
 */
function emailOrPlaceholder(email: string): string {
  if (email !== "") {
    return email;
  }
  return `${newId("visitor")}@visitors.invalid`;
}

// ---------- Checks ----------

function checkLiveChatIsOn(settings: StoredWidgetSettings): void {
  if (!settings.enabled || !settings.liveChat) {
    throw new RequestError(409, "Live chat is turned off. Leave a message and we'll answer by email.");
  }
}

/** Lower-case, and only required when the widget's settings say so. Empty means the customer didn't give one. */
function checkEmail(email: string, rule: Exclude<WidgetFieldRule, "hidden">): string {
  const trimmed = email.trim().toLowerCase();
  if (trimmed === "" && rule === "required") {
    throw new RequestError(400, "Enter your email address so we can reply if you leave.");
  }
  if (trimmed !== "" && !EMAIL_PATTERN.test(trimmed)) {
    throw new RequestError(400, "Enter an email address like name@example.com.");
  }
  return trimmed;
}

function checkFirstMessage(message: string): string {
  const trimmed = message.trim();
  if (trimmed === "") {
    throw new RequestError(400, "Write a message first.");
  }
  if (trimmed.length > MAX_CHAT_MESSAGE_LENGTH) {
    throw new RequestError(400, `Keep a message to ${MAX_CHAT_MESSAGE_LENGTH} characters.`);
  }
  return trimmed;
}

/** What the customer typed, or the start of their email address, or "Website visitor". */
function customerName(name: string, email: string): string {
  const trimmed = name.trim().slice(0, MAX_NAME_LENGTH);
  if (trimmed !== "") {
    return trimmed;
  }
  if (email !== "") {
    return email.split("@")[0];
  }
  return ANONYMOUS_NAME;
}

// ---------- Who answers ----------

/** Only roles that can work tickets answer chats. */
const canWorkTickets = sql`EXISTS (SELECT 1 FROM json_each(${roles.permissions}) WHERE json_each.value = 'workTickets')`;

function answeringAgents(db: Db, workspaceId: Id) {
  return db
    .select({ id: agents.id, availability: agents.availability })
    .from(agents)
    .innerJoin(roles, and(eq(roles.workspaceId, agents.workspaceId), eq(roles.id, agents.roleId)))
    .where(and(eq(agents.workspaceId, workspaceId), eq(agents.status, "active"), isNull(agents.trashedAt), canWorkTickets));
}

/** Someone who answers chats is online now: a chat can start. The widget's config says so too. */
export async function someoneIsOnline(db: Db, workspaceId: Id): Promise<boolean> {
  for (const agent of await answeringAgents(db, workspaceId)) {
    if (agent.availability === "online") {
      return true;
    }
  }
  return false;
}

/** Each teammate who answers chats gets a notification. (createCustomerConversation already popped the chat up on every dashboard and ran the hooks.) */
async function tellAnsweringAgents(env: Env, db: Db, workspaceId: Id, ticketId: Id, customerName: string, subject: string): Promise<void> {
  for (const agent of await answeringAgents(db, workspaceId)) {
    await notifyAgent(env, db, workspaceId, { agentId: agent.id, kind: "chat_started", ticketId, title: `${customerName} started a chat`, body: subject });
  }
}
