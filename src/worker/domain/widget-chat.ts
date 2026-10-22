import { and, asc, eq } from "drizzle-orm";
import type { Id, WidgetChat, WidgetChatLine, WidgetChatRating } from "../../shared/types";
import { runTogether, type Db } from "../db/client";
import { customers, messages, tickets } from "../db/schema";
import { emitWebhookEvent, runAutomations } from "../hooks/automations";
import { notifyAgent, publishLiveEvent } from "../hooks/realtime";
import { RequestError } from "../lib/errors";
import { addCustomerMessage, addEvent, addRatingEvent, firstLine } from "./thread";
import { getFullTicket } from "./ticket-records";
import { findSatisfactionSettings, type ChatSession } from "./widget-access";

/**
 * A chat the website widget has open, from the customer's side: reading it, writing,
 * typing, ending it and rating it. Every call comes with the chat's session token
 * (widget-access.ts), which names the one ticket it may touch. Starting a chat is
 * widget-chat-start.ts; the dashboard's side is live-chat.ts.
 */

export const MAX_CHAT_MESSAGE_LENGTH = 5_000;
const MAX_RATING_COMMENT_LENGTH = 1_000;

interface ChatTicket {
  id: Id;
  status: string;
  chatStatus: "waiting" | "active" | "ended" | null;
  chatCustomerTyping: boolean;
  assigneeAgentId: Id | null;
  subject: string;
  customerId: Id;
  customerName: string;
}

async function loadChatTicket(db: Db, session: ChatSession): Promise<ChatTicket> {
  const rows = await db
    .select({
      id: tickets.id,
      status: tickets.status,
      chatStatus: tickets.chatStatus,
      chatCustomerTyping: tickets.chatCustomerTyping,
      assigneeAgentId: tickets.assigneeAgentId,
      subject: tickets.subject,
      customerId: tickets.customerId,
      customerName: customers.name,
    })
    .from(tickets)
    .innerJoin(customers, eq(customers.id, tickets.customerId))
    .where(and(eq(tickets.workspaceId, session.workspaceId), eq(tickets.id, session.ticketId)))
    .limit(1);
  const ticket = rows[0];
  if (!ticket) {
    throw new RequestError(404, "This chat doesn't exist any more. Start a new one.");
  }
  return ticket;
}

function hasEnded(ticket: ChatTicket): boolean {
  return ticket.chatStatus === null || ticket.chatStatus === "ended";
}

// ---------- Reading the chat ----------

type MessageRow = typeof messages.$inferSelect;

/** Customer messages, replies, and the "joined" and "ended" lines. Notes and every other event stay in the dashboard. */
function toChatLine(row: MessageRow): WidgetChatLine | null {
  if (row.kind === "customer" || row.kind === "reply") {
    return { id: row.id, kind: row.kind, event: null, authorName: row.authorName, body: row.body, createdAt: row.createdAt, ai: row.authorId === "ai" };
  }
  if (row.kind === "event" && (row.event === "joined" || row.event === "ended")) {
    return { id: row.id, kind: "event", event: row.event, authorName: row.authorName, body: "", createdAt: row.createdAt, ai: false };
  }
  return null;
}

export async function getWidgetChat(db: Db, session: ChatSession): Promise<WidgetChat> {
  const ticket = await loadChatTicket(db, session);
  const rows = await db
    .select()
    .from(messages)
    .where(and(eq(messages.workspaceId, session.workspaceId), eq(messages.ticketId, ticket.id)))
    .orderBy(asc(messages.createdAt), asc(messages.id));
  const lines: WidgetChatLine[] = [];
  let rated = false;
  for (const row of rows) {
    const line = toChatLine(row);
    if (line) {
      lines.push(line);
    }
    if (row.event === "rated") {
      rated = true;
    }
  }
  return { status: ticket.chatStatus ?? "ended", lines, rated };
}

// ---------- Writing ----------

function checkMessage(body: string): string {
  const trimmed = body.trim();
  if (trimmed === "") {
    throw new RequestError(400, "Write a message first.");
  }
  if (trimmed.length > MAX_CHAT_MESSAGE_LENGTH) {
    throw new RequestError(400, `Keep a message to ${MAX_CHAT_MESSAGE_LENGTH} characters.`);
  }
  return trimmed;
}

/** The customer writes in the chat: the inbox updates, "customer replied" rules run, and the assignee hears about it. */
export async function sendWidgetMessage(env: Env, db: Db, session: ChatSession, body: string, now: Date): Promise<WidgetChat> {
  const ticket = await loadChatTicket(db, session);
  if (hasEnded(ticket)) {
    throw new RequestError(409, "This chat has ended. Start a new one to keep talking.");
  }
  const text = checkMessage(body);
  const { workspaceId } = session;
  await runTogether(
    db,
    addCustomerMessage(db, workspaceId, { ticketId: ticket.id, customerId: ticket.customerId, customerName: ticket.customerName, body: text }, now),
  );
  await publishLiveEvent(env, workspaceId, { type: "ticket_changed", ticketId: ticket.id });
  await runAutomations(env, db, workspaceId, "customer_replied", ticket.id);
  await emitWebhookEvent(env, db, workspaceId, "conversation.customer_replied", await getFullTicket(db, workspaceId, ticket.id));
  if (ticket.assigneeAgentId !== null) {
    const title = `${ticket.customerName} replied`;
    await notifyAgent(env, db, workspaceId, { agentId: ticket.assigneeAgentId, kind: "customer_message", ticketId: ticket.id, title, body: firstLine(text) });
  }
  return getWidgetChat(db, session);
}

/** "Marco is typing" in the dashboard. Only a change is written, and the widget sends one at most every few seconds. */
export async function setWidgetTyping(env: Env, db: Db, session: ChatSession, typing: boolean): Promise<void> {
  const ticket = await loadChatTicket(db, session);
  if (hasEnded(ticket) || ticket.chatCustomerTyping === typing) {
    return;
  }
  await db
    .update(tickets)
    .set({ chatCustomerTyping: typing })
    .where(and(eq(tickets.workspaceId, session.workspaceId), eq(tickets.id, ticket.id)));
  await publishLiveEvent(env, session.workspaceId, { type: "ticket_changed", ticketId: ticket.id });
}

/** The widget opened or closed its live connection: the dashboard shows whether the customer is still there. */
export async function setCustomerOnline(env: Env, db: Db, session: ChatSession, online: boolean): Promise<void> {
  const ticket = await loadChatTicket(db, session);
  if (hasEnded(ticket)) {
    return;
  }
  let typing = ticket.chatCustomerTyping;
  if (!online) {
    typing = false;
  }
  await db
    .update(tickets)
    .set({ chatCustomerOnline: online, chatCustomerTyping: typing })
    .where(and(eq(tickets.workspaceId, session.workspaceId), eq(tickets.id, ticket.id)));
  await publishLiveEvent(env, session.workspaceId, { type: "ticket_changed", ticketId: ticket.id });
}

// ---------- Ending and rating ----------

/** The customer ends the chat. Ending twice is fine: the widget may send it again after a dropped connection. */
export async function endWidgetChat(env: Env, db: Db, session: ChatSession, now: Date): Promise<WidgetChat> {
  const ticket = await loadChatTicket(db, session);
  if (!hasEnded(ticket)) {
    const { workspaceId } = session;
    const markEnded = db
      .update(tickets)
      .set({ chatStatus: "ended", chatWaitingSince: null, chatCustomerOnline: false, chatCustomerTyping: false })
      .where(and(eq(tickets.workspaceId, workspaceId), eq(tickets.id, ticket.id)));
    const event = addEvent(db, workspaceId, { ticketId: ticket.id, event: "ended", authorId: ticket.customerId, authorName: ticket.customerName }, now);
    await runTogether(db, [markEnded, ...event]);
    await publishLiveEvent(env, workspaceId, { type: "ticket_changed", ticketId: ticket.id });
  }
  return getWidgetChat(db, session);
}

function checkComment(comment: string, askForComment: boolean): string {
  if (!askForComment) {
    return "";
  }
  const trimmed = comment.trim();
  if (trimmed.length > MAX_RATING_COMMENT_LENGTH) {
    throw new RequestError(400, `Keep the comment to ${MAX_RATING_COMMENT_LENGTH} characters.`);
  }
  return trimmed;
}

/**
 * The customer rates the conversation on the widget's "Chat ended" screen. Like a
 * rating from the email, it is a "rated" event in the thread, and a Bad one tells the assignee.
 */
export async function rateWidgetChat(env: Env, db: Db, session: ChatSession, rating: WidgetChatRating, now: Date): Promise<WidgetChat> {
  const { workspaceId } = session;
  const settings = await findSatisfactionSettings(db, workspaceId);
  if (!settings || !settings.enabled) {
    throw new RequestError(409, "Ratings are turned off.");
  }
  const ticket = await loadChatTicket(db, session);
  if (!hasEnded(ticket)) {
    throw new RequestError(409, "Rate the chat once it has ended.");
  }
  const chat = await getWidgetChat(db, session);
  if (chat.rated) {
    throw new RequestError(409, "You've already rated this conversation. Thank you!");
  }
  const comment = checkComment(rating.comment, settings.askForComment);
  const ratingInput = { ticketId: ticket.id, customerId: ticket.customerId, customerName: ticket.customerName, score: rating.score, comment };
  await runTogether(db, addRatingEvent(db, workspaceId, ratingInput, now));
  await publishLiveEvent(env, workspaceId, { type: "ticket_changed", ticketId: ticket.id });
  await emitWebhookEvent(env, db, workspaceId, "conversation.rated", await getFullTicket(db, workspaceId, ticket.id));
  if (rating.score === "bad" && ticket.assigneeAgentId !== null) {
    let body = ticket.subject;
    if (comment !== "") {
      body = comment;
    }
    const title = `${ticket.customerName} rated the conversation Bad`;
    await notifyAgent(env, db, workspaceId, { agentId: ticket.assigneeAgentId, kind: "rating_bad", ticketId: ticket.id, title, body });
  }
  return { ...chat, rated: true };
}
