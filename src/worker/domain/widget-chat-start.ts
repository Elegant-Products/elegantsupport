import { and, asc, eq, isNull, sql } from "drizzle-orm";
import type { Id, WidgetChatSession, WidgetChatStart, WidgetFieldRule, WidgetSettings } from "../../shared/types";
import { runTogether, type Db, type Statement } from "../db/client";
import { agents, customers, mailboxes, roles, tickets } from "../db/schema";
import { emitWebhookEvent, runAutomations } from "../hooks/automations";
import { notifyAgent, publishLiveEvent } from "../hooks/realtime";
import { RequestError } from "../lib/errors";
import { newId } from "../lib/ids";
import { isoTime } from "../lib/time";
import { firstLine } from "../../shared/message-preview";
import { nextTicketNumber } from "./conversations";
import { addThreadMessage } from "./thread";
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
const MAX_SUBJECT_LENGTH = 120;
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
  const { workspaceId, settings } = await findWidgetByEmbedKey(db, input.embedKey);
  checkOrigin(origin, appOrigin, settings);
  checkLiveChatIsOn(settings);
  const email = checkEmail(input.email, settings.chatEmail);
  const message = checkFirstMessage(input.message);
  if (!(await someoneIsOnline(db, workspaceId))) {
    throw new RequestError(409, "Nobody is online right now. Leave a message and we'll answer by email.");
  }
  const mailboxId = await chatMailbox(db, workspaceId);
  const customer = await findOrAddCustomer(db, workspaceId, customerName(input.name, email), email, now);

  const ticketId = newId("tk");
  const session = await createChatSession(db, workspaceId, ticketId, now);
  const firstMessage = addThreadMessage(
    db,
    workspaceId,
    { ticketId, kind: "customer", authorId: customer.id, authorName: customer.name, body: message, signature: null, files: [] },
    now,
  );
  await runTogether(db, [
    ...customer.statements,
    insertChatTicket(db, workspaceId, { ticketId, mailboxId, customerId: customer.id, subject: subjectFrom(message) }, now),
    ...firstMessage.statements,
    session.statement,
  ]);

  await announceChat(env, db, workspaceId, ticketId, customer.name, subjectFrom(message));
  if (customer.isNew) {
    await emitWebhookEvent(env, db, workspaceId, "customer.created", { customer: { id: customer.id, name: customer.name, email } });
  }
  return { token: session.token, chat: await getWidgetChat(db, { workspaceId, ticketId }) };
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

function subjectFrom(message: string): string {
  return firstLine(message).slice(0, MAX_SUBJECT_LENGTH);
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

/** The inbox a chat lands in: the workspace's first mailbox. */
async function chatMailbox(db: Db, workspaceId: Id): Promise<Id> {
  const mailbox = await db.query.mailboxes.findFirst({
    columns: { id: true },
    where: eq(mailboxes.workspaceId, workspaceId),
    orderBy: asc(mailboxes.createdAt),
  });
  if (!mailbox) {
    throw new RequestError(409, "This helpdesk can't take chats yet. Try again later.");
  }
  return mailbox.id;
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

// ---------- The new rows ----------

interface ChatCustomer {
  id: Id;
  name: string;
  isNew: boolean;
  statements: Statement[];
}

/**
 * A customer with this email is the same customer. Without an email a new customer is added each time,
 * with an address in the reserved .invalid domain, which never receives mail.
 */
async function findOrAddCustomer(db: Db, workspaceId: Id, name: string, email: string, now: Date): Promise<ChatCustomer> {
  if (email !== "") {
    const existing = await db.query.customers.findFirst({
      columns: { id: true, name: true },
      where: and(eq(customers.workspaceId, workspaceId), eq(customers.email, email)),
    });
    if (existing) {
      const seen = db
        .update(customers)
        .set({ lastSeenAt: isoTime(now) })
        .where(and(eq(customers.workspaceId, workspaceId), eq(customers.id, existing.id)));
      return { id: existing.id, name: existing.name, isNew: false, statements: [seen] };
    }
  }
  const id = newId("cu");
  let address = email;
  if (address === "") {
    address = `${id}@visitors.invalid`;
  }
  const insert = db.insert(customers).values({
    id,
    workspaceId,
    name,
    email: address,
    company: null,
    licence: null,
    createdAt: isoTime(now),
    lastSeenAt: isoTime(now),
    trashedAt: null,
  });
  return { id, name, isNew: true, statements: [insert] };
}

interface NewChatTicket {
  ticketId: Id;
  mailboxId: Id;
  customerId: Id;
  subject: string;
}

/** Waiting for a teammate, unassigned, unread, with the workspace's next number. */
function insertChatTicket(db: Db, workspaceId: Id, input: NewChatTicket, now: Date): Statement {
  const createdAt = isoTime(now);
  return db.insert(tickets).values({
    id: input.ticketId,
    workspaceId,
    number: nextTicketNumber(workspaceId),
    subject: input.subject,
    status: "open",
    priority: "normal",
    assigneeKind: "none",
    assigneeAgentId: null,
    mailboxId: input.mailboxId,
    channel: "chat",
    customerId: input.customerId,
    preview: "",
    lastMessageAt: createdAt,
    messageCount: 0,
    unread: true,
    chatStatus: "waiting",
    chatCustomerOnline: true,
    chatWaitingSince: createdAt,
    chatCustomerTyping: false,
    snoozedUntil: null,
    mergedIntoTicketId: null,
    createdAt,
    trashedAt: null,
  });
}
