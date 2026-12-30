import { and, asc, eq } from "drizzle-orm";
import type { Id, LiveEvent, TicketChannel } from "../../shared/types";
import { runTogether, type Db, type Statement } from "../db/client";
import { customers, mailboxes, tickets } from "../db/schema";
import { answerNewConversation } from "../hooks/ai";
import { emitWebhookEvent, runAutomations } from "../hooks/automations";
import { publishLiveEvent } from "../hooks/realtime";
import { notFound, RequestError } from "../lib/errors";
import { newId } from "../lib/ids";
import { isoTime } from "../lib/time";
import { takeTicketNumber, takenTicketNumber } from "./conversations";
import { emitConversationEvent } from "./ticket-effects";
import { getTicketSummary } from "./ticket-records";
import { addThreadMessage, findUploadedFiles } from "./thread";

/**
 * A customer starting a conversation, however they reach the workspace: an email to
 * a mailbox, the help centre's contact form, or a chat from the website widget. Every
 * new customer conversation is saved by saveCustomerConversation and announced by
 * announceCustomerConversation, so each one finds or adds its customer the same way, is
 * numbered the same way, and runs the same hooks. An email does both in one go
 * (createCustomerConversation); a form or chat answers the customer in between. A
 * customer's later messages go through addCustomerMessage.
 */

export interface CustomerConversationInput {
  channel: TicketChannel;
  /** Where it lands. Without one, the workspace's first mailbox. */
  mailboxId?: Id;
  /** `name` may be empty: the customer then goes by the start of their address. */
  customer: { email: string; name: string };
  /** The address an email came from, when the customer is its Reply-To instead; null otherwise. */
  sentFrom: string | null;
  /** May be empty: the message's first line stands in. */
  subject: string;
  body: string;
  /** Files already stored for the first message (attachments rows with no message yet). */
  attachmentIds: Id[];
  /** The contact form or chat passed Turnstile. Always false for email. */
  turnstilePassed: boolean;
  /** The website widget visitor who started it, so it shows in their conversations (widget-history.ts); null for email. */
  widgetVisitorId: Id | null;
}

export interface CustomerConversation {
  ticketId: Id;
  messageId: Id;
  channel: TicketChannel;
  customer: { id: Id; name: string; email: string };
  /** The address wrote in for the first time, so the customer was just added. */
  newCustomer: boolean;
}

const SUBJECT_FROM_MESSAGE_LENGTH = 80;

/** The subject, or the message's first line cut at a word when there is none. */
function subjectOf(input: CustomerConversationInput): string {
  const subject = input.subject.trim();
  if (subject !== "") {
    return subject;
  }
  const firstLine = input.body.trim().split("\n")[0].trim();
  if (firstLine.length <= SUBJECT_FROM_MESSAGE_LENGTH) {
    return firstLine;
  }
  const cut = firstLine.slice(0, SUBJECT_FROM_MESSAGE_LENGTH);
  return `${cut.slice(0, cut.lastIndexOf(" "))}…`;
}

/** The given mailbox, which must be the workspace's own. */
async function givenMailbox(db: Db, workspaceId: Id, mailboxId: Id): Promise<Id> {
  const mailbox = await db.query.mailboxes.findFirst({ where: and(eq(mailboxes.workspaceId, workspaceId), eq(mailboxes.id, mailboxId)) });
  if (!mailbox) {
    throw notFound("mailbox");
  }
  return mailbox.id;
}

function findFirstMailbox(db: Db, workspaceId: Id) {
  return db.query.mailboxes.findFirst({ where: eq(mailboxes.workspaceId, workspaceId), orderBy: [asc(mailboxes.createdAt), asc(mailboxes.id)] });
}

/** The workspace's first mailbox. A workspace without one can't take messages yet. */
export async function firstMailbox(db: Db, workspaceId: Id): Promise<Id> {
  const mailbox = await findFirstMailbox(db, workspaceId);
  if (!mailbox) {
    throw new RequestError(409, "This workspace has no mailbox yet, so it can't take messages.");
  }
  return mailbox.id;
}

/** The first mailbox's support address, for a customer to email directly; null without a mailbox. */
export async function firstSupportAddress(db: Db, workspaceId: Id): Promise<string | null> {
  const mailbox = await findFirstMailbox(db, workspaceId);
  return mailbox?.supportAddress ?? null;
}

async function mailboxFor(db: Db, workspaceId: Id, mailboxId: Id | undefined): Promise<Id> {
  if (mailboxId === undefined) {
    return firstMailbox(db, workspaceId);
  }
  return givenMailbox(db, workspaceId, mailboxId);
}

// ---------- The customer ----------

export interface FoundCustomer {
  id: Id;
  name: string;
  email: string;
  isNew: boolean;
}

/** What a customer goes by until a message gives their name: the start of their address. */
function nameFromAddress(email: string): string {
  return email.split("@")[0];
}

function nameFor(given: CustomerConversationInput["customer"], email: string): string {
  const name = given.name.trim();
  if (name !== "") {
    return name;
  }
  return nameFromAddress(email);
}

async function customerByEmail(db: Db, workspaceId: Id, email: string) {
  return db.query.customers.findFirst({ where: and(eq(customers.workspaceId, workspaceId), eq(customers.email, email)) });
}

/**
 * The customer with this address, or a new one: every customer is added here, whoever
 * starts the conversation (the customer, an agent, an import), so they all get the same
 * defaults. Addresses are stored lower-case. A customer still known only by their
 * address takes the name given now. One in Trash still gets the conversation: a
 * customer's message is never lost (an agent's new conversation refuses them first).
 */
export async function upsertCustomer(db: Db, workspaceId: Id, given: CustomerConversationInput["customer"], now: Date): Promise<FoundCustomer> {
  const email = given.email.trim().toLowerCase();
  const name = nameFor(given, email);
  const existing = await customerByEmail(db, workspaceId, email);
  if (existing) {
    const knownOnlyByAddress = existing.name === nameFromAddress(existing.email) && given.name.trim() !== "";
    if (knownOnlyByAddress) {
      await db.update(customers).set({ name }).where(eq(customers.id, existing.id));
      return { id: existing.id, name, email, isNew: false };
    }
    return { id: existing.id, name: existing.name, email, isNew: false };
  }
  const id = newId("cu");
  await db
    .insert(customers)
    .values({ id, workspaceId, name, email, company: null, createdAt: isoTime(now), lastSeenAt: null, trashedAt: null })
    .onConflictDoNothing();
  // Two messages from a new address at once: the first one added the customer.
  const created = await customerByEmail(db, workspaceId, email);
  if (!created) {
    throw new Error("The customer couldn't be saved.");
  }
  return { id: created.id, name: created.name, email, isNew: created.id === id };
}

// ---------- The ticket ----------

/** A chat starts waiting for a teammate, with the customer online; every other channel has no live chat. */
function chatColumns(channel: TicketChannel, now: Date) {
  if (channel === "chat") {
    return { chatStatus: "waiting" as const, chatCustomerOnline: true, chatWaitingSince: isoTime(now), chatCustomerTyping: false };
  }
  return { chatStatus: null, chatCustomerOnline: false, chatWaitingSince: null, chatCustomerTyping: false };
}

function insertTicket(db: Db, workspaceId: Id, ticketId: Id, mailboxId: Id, customerId: Id, input: CustomerConversationInput, now: Date): Statement {
  return db.insert(tickets).values({
    id: ticketId,
    workspaceId,
    number: takenTicketNumber(workspaceId),
    subject: subjectOf(input),
    status: "open",
    priority: "normal",
    assigneeKind: "none",
    assigneeAgentId: null,
    mailboxId,
    channel: input.channel,
    customerId,
    preview: "",
    lastMessageAt: isoTime(now),
    messageCount: 0,
    unread: true,
    ...chatColumns(input.channel, now),
    turnstilePassed: input.turnstilePassed,
    customerFromReplyTo: input.sentFrom !== null,
    widgetVisitorId: input.widgetVisitorId,
    snoozedUntil: null,
    mergedIntoTicketId: null,
    createdAt: isoTime(now),
    trashedAt: null,
  });
}

/** Dashboards hear about a new chat as one, so it can pop up; any other new ticket just changed the lists. */
function arrivalEvent(ticketId: Id, channel: TicketChannel, customerName: string): LiveEvent {
  if (channel === "chat") {
    return { type: "chat_arrived", ticketId, customerName };
  }
  return { type: "ticket_changed", ticketId };
}

/** Saves the ticket with the customer's first message (and its files) in one batch, without running rules or telling anyone. */
export async function saveCustomerConversation(db: Db, workspaceId: Id, input: CustomerConversationInput, now: Date): Promise<CustomerConversation> {
  const mailboxId = await mailboxFor(db, workspaceId, input.mailboxId);
  const files = await findUploadedFiles(db, workspaceId, input.attachmentIds);
  const customer = await upsertCustomer(db, workspaceId, input.customer, now);

  const ticketId = newId("tk");
  const added = addThreadMessage(
    db,
    workspaceId,
    { ticketId, kind: "customer", authorId: customer.id, authorName: customer.name, body: input.body, signature: null, senderEmail: input.sentFrom, files },
    now,
  );
  await runTogether(db, [takeTicketNumber(db, workspaceId), insertTicket(db, workspaceId, ticketId, mailboxId, customer.id, input, now), ...added.statements]);

  const customerData = { id: customer.id, name: customer.name, email: customer.email };
  return { ticketId, messageId: added.messageId, channel: input.channel, customer: customerData, newCustomer: customer.isNew };
}

/**
 * Tells everyone about a saved conversation: open dashboards, webhooks (a new customer
 * first), the "conversation created" rules, and the AI teammate. It takes seconds when a
 * rule or the out-of-hours reply sends something, so a form or chat runs it after its
 * answer (lib/after-answer.ts).
 */
export async function announceCustomerConversation(env: Env, db: Db, workspaceId: Id, saved: CustomerConversation): Promise<void> {
  const { ticketId, channel, customer } = saved;
  await publishLiveEvent(env, workspaceId, arrivalEvent(ticketId, channel, customer.name));
  if (saved.newCustomer) {
    await emitWebhookEvent(env, db, workspaceId, "customer.created", { customer });
  }
  await emitConversationEvent(env, db, workspaceId, "conversation.created", await getTicketSummary(db, workspaceId, ticketId), {});
  await runAutomations(env, db, workspaceId, "conversation_created", ticketId);
  await answerNewConversation(env, db, workspaceId, ticketId);
}

/** Saves the conversation, then runs what follows. */
export async function createCustomerConversation(
  env: Env,
  db: Db,
  workspaceId: Id,
  input: CustomerConversationInput,
  now: Date,
): Promise<CustomerConversation> {
  const saved = await saveCustomerConversation(db, workspaceId, input, now);
  await announceCustomerConversation(env, db, workspaceId, saved);
  return saved;
}
