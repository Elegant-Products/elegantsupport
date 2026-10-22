import { and, eq, isNull, sql } from "drizzle-orm";
import type { Id, WidgetChatSession, WidgetChatStart, WidgetFieldRule, WidgetSettings } from "../../shared/types";
import { runTogether, type Db, type Statement } from "../db/client";
import { agents, roles, tickets } from "../db/schema";
import { emitWebhookEvent, runAutomations } from "../hooks/automations";
import { notifyAgent, publishLiveEvent } from "../hooks/realtime";
import { RequestError } from "../lib/errors";
import { newId } from "../lib/ids";
import { isoTime } from "../lib/time";
import { receiveContactForm } from "./contact-form";
import { emitConversationEvent } from "./ticket-effects";
import { getTicketSummary } from "./ticket-records";
import { checkOrigin, createChatSession, findWidgetByEmbedKey } from "./widget-access";
import { getWidgetChat, MAX_CHAT_MESSAGE_LENGTH } from "./widget-chat";

/**
 * A customer starts a chat from the website widget: a new chat ticket that waits for
 * a teammate, its customer (found by email, or added), and the session token the
 * widget uses from then on. Every teammate who can work tickets hears about it.
 */

const MAX_NAME_LENGTH = 100;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
/** The name of a customer who gave neither a name nor an email. */
const ANONYMOUS_NAME = "Website visitor";

export async function startWidgetChat(
  env: Env,
  db: Db,
  input: WidgetChatStart,
  origin: string | undefined,
  appOrigin: string,
  now: Date,
): Promise<WidgetChatSession> {
  const { workspaceId, settings } = await findWidgetByEmbedKey(db, input.embedKey, now);
  checkOrigin(origin, appOrigin, settings);
  checkLiveChatIsOn(settings);
  const email = checkEmail(input.email, settings.chatEmail);
  const message = checkFirstMessage(input.message);
  if (!(await someoneIsOnline(db, workspaceId))) {
    throw new RequestError(409, "Nobody is online right now. Leave a message and we'll answer by email.");
  }

  // TODO(lead): switch to createCustomerConversation
  const contact = { name: customerName(input.name, email), email: emailOrPlaceholder(email), subject: "", message };
  const received = await receiveContactForm(db, workspaceId, contact, now);
  const ticketId = received.ticket.id;
  const session = await createChatSession(db, workspaceId, ticketId, now);
  await runTogether(db, [makeWaitingChat(db, workspaceId, ticketId, now), session.statement]);

  await announceChat(env, db, workspaceId, ticketId, received.customer.name, received.ticket.subject);
  if (received.newCustomer) {
    await emitWebhookEvent(env, db, workspaceId, "customer.created", { customer: received.customer });
  }
  return { token: session.token, chat: await getWidgetChat(db, { workspaceId, ticketId }) };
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

/** The new ticket is a live chat, waiting for a teammate, with the customer online. */
function makeWaitingChat(db: Db, workspaceId: Id, ticketId: Id, now: Date): Statement {
  return db
    .update(tickets)
    .set({ channel: "chat", chatStatus: "waiting", chatCustomerOnline: true, chatWaitingSince: isoTime(now), chatCustomerTyping: false })
    .where(and(eq(tickets.workspaceId, workspaceId), eq(tickets.id, ticketId)));
}

// ---------- Checks ----------

function checkLiveChatIsOn(settings: WidgetSettings): void {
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

async function someoneIsOnline(db: Db, workspaceId: Id): Promise<boolean> {
  for (const agent of await answeringAgents(db, workspaceId)) {
    if (agent.availability === "online") {
      return true;
    }
  }
  return false;
}

/** The new chat pops up on every dashboard, and each teammate who answers chats gets a notification. Then the "conversation created" rules run. */
async function announceChat(env: Env, db: Db, workspaceId: Id, ticketId: Id, customerName: string, subject: string): Promise<void> {
  await publishLiveEvent(env, workspaceId, { type: "chat_arrived", ticketId, customerName });
  for (const agent of await answeringAgents(db, workspaceId)) {
    await notifyAgent(env, db, workspaceId, { agentId: agent.id, kind: "chat_started", ticketId, title: `${customerName} started a chat`, body: subject });
  }
  await runAutomations(env, db, workspaceId, "conversation_created", ticketId);
  await emitConversationEvent(env, db, workspaceId, "conversation.created", await getTicketSummary(db, workspaceId, ticketId), {});
}
