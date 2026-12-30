import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import { AI_AUTHOR_ID } from "../ai/author";
import type { Id, WidgetAttachment, WidgetChat, WidgetChatLine, WidgetChatRating, WidgetMessageInput } from "../../shared/types";
import { runTogether, type Db } from "../db/client";
import { agents, attachments, customers, messages, tickets, users } from "../db/schema";
import { publishLiveEvent } from "../hooks/realtime";
import { RequestError } from "../lib/errors";
import { addCustomerMessage } from "./customer-messages";
import { openAttachment, storeUpload, type IncomingFile, type StoredFile } from "./files";
import { addEvent } from "./thread";
import { recordRating } from "./satisfaction";
import { findSatisfactionSettings, type ChatSession } from "./widget-access";
import { readWidgetSettings } from "./widget-settings";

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

/** The chat's ticket. A chat an agent moved to Trash is gone for the visitor too, as a trashed email thread is. */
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
    .where(and(eq(tickets.workspaceId, session.workspaceId), eq(tickets.id, session.ticketId), isNull(tickets.trashedAt)))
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

/** The message kinds the customer sees, files included. Notes and their files stay in the dashboard. */
const CUSTOMER_VISIBLE_KINDS = ["customer", "reply"] as const;

/** Customer messages, replies, and the "joined" and "ended" lines. Notes and every other event stay in the dashboard. */
function toChatLine(row: MessageRow, authorPhotoUrl: string | null, files: WidgetAttachment[]): WidgetChatLine | null {
  if (row.kind === "customer" || row.kind === "reply") {
    return {
      id: row.id,
      kind: row.kind,
      event: null,
      authorName: row.authorName,
      body: row.body,
      createdAt: row.createdAt,
      ai: row.authorId === AI_AUTHOR_ID,
      authorPhotoUrl,
      attachments: files,
    };
  }
  if (row.kind === "event" && (row.event === "joined" || row.event === "ended")) {
    return {
      id: row.id,
      kind: "event",
      event: row.event,
      authorName: row.authorName,
      body: "",
      createdAt: row.createdAt,
      ai: false,
      authorPhotoUrl: null,
      attachments: [],
    };
  }
  return null;
}

/** Every file on the ticket's messages, grouped by message. */
async function filesByMessage(db: Db, workspaceId: Id, ticketId: Id): Promise<Map<Id, WidgetAttachment[]>> {
  const rows = await db
    .select({
      messageId: messages.id,
      id: attachments.id,
      fileName: attachments.fileName,
      sizeBytes: attachments.sizeBytes,
      contentType: attachments.contentType,
    })
    .from(attachments)
    .innerJoin(messages, eq(messages.id, attachments.messageId))
    .where(and(eq(attachments.workspaceId, workspaceId), eq(messages.ticketId, ticketId)))
    .orderBy(asc(attachments.createdAt), asc(attachments.id));
  const byMessage = new Map<Id, WidgetAttachment[]>();
  for (const row of rows) {
    const file: WidgetAttachment = { id: row.id, fileName: row.fileName, sizeBytes: row.sizeBytes, contentType: row.contentType };
    const files = byMessage.get(row.messageId);
    if (files) {
      files.push(file);
    } else {
      byMessage.set(row.messageId, [file]);
    }
  }
  return byMessage;
}

export interface WidgetThread {
  lines: WidgetChatLine[];
  /** The customer already rated the conversation. */
  rated: boolean;
}

/** A ticket's thread as the widget shows it, in the live chat and in the visitor's old conversations alike. */
export async function readWidgetThread(db: Db, workspaceId: Id, ticketId: Id): Promise<WidgetThread> {
  // Only a teammate's message finds an agent, so only their replies have a photo.
  const rows = await db
    .select({ message: messages, authorPhotoUrl: users.avatarUrl })
    .from(messages)
    .leftJoin(agents, eq(agents.id, messages.authorId))
    .leftJoin(users, eq(users.id, agents.userId))
    .where(and(eq(messages.workspaceId, workspaceId), eq(messages.ticketId, ticketId)))
    .orderBy(asc(messages.createdAt), asc(messages.id));
  const files = await filesByMessage(db, workspaceId, ticketId);
  const lines: WidgetChatLine[] = [];
  let rated = false;
  for (const { message, authorPhotoUrl } of rows) {
    const line = toChatLine(message, authorPhotoUrl, files.get(message.id) ?? []);
    if (line) {
      lines.push(line);
    }
    if (message.event === "rated") {
      rated = true;
    }
  }
  return { lines, rated };
}

/**
 * A file on one of the ticket's customer messages or replies, for the widget. A file on a
 * note, or on another ticket, is a 404, so a token only ever opens what its thread shows.
 */
export async function readWidgetAttachment(env: Env, db: Db, workspaceId: Id, ticketId: Id, attachmentId: Id): Promise<StoredFile> {
  const [row] = await db
    .select({ attachment: attachments })
    .from(attachments)
    .innerJoin(messages, eq(messages.id, attachments.messageId))
    .where(
      and(
        eq(attachments.workspaceId, workspaceId),
        eq(attachments.id, attachmentId),
        eq(messages.ticketId, ticketId),
        inArray(messages.kind, [...CUSTOMER_VISIBLE_KINDS]),
      ),
    )
    .limit(1);
  if (!row) {
    throw new RequestError(404, "That file isn't here any more.");
  }
  return openAttachment(env, row.attachment);
}

export async function getWidgetChat(db: Db, session: ChatSession): Promise<WidgetChat> {
  const ticket = await loadChatTicket(db, session);
  const thread = await readWidgetThread(db, session.workspaceId, ticket.id);
  return { conversationId: ticket.id, status: ticket.chatStatus ?? "ended", lines: thread.lines, rated: thread.rated };
}

// ---------- Writing ----------

/** The message as addCustomerMessage takes it. Files alone are a message too. */
export function checkMessage(input: WidgetMessageInput): { body: string; attachmentIds: Id[]; sender: null } {
  const trimmed = input.body.trim();
  if (trimmed === "" && input.attachmentIds.length === 0) {
    throw new RequestError(400, "Write a message first.");
  }
  if (trimmed.length > MAX_CHAT_MESSAGE_LENGTH) {
    throw new RequestError(400, `Keep a message to ${MAX_CHAT_MESSAGE_LENGTH} characters.`);
  }
  return { body: trimmed, attachmentIds: input.attachmentIds, sender: null };
}

/**
 * A file the customer attaches in the widget, before the message that carries it, while
 * the widget's "Let customers attach files" setting is on. Like an agent's upload, a
 * file no message takes is swept after a day.
 */
export async function uploadWidgetFile(env: Env, db: Db, workspaceId: Id, file: IncomingFile, now: Date): Promise<WidgetAttachment> {
  const settings = await readWidgetSettings(db, workspaceId, now);
  if (!settings.attachments) {
    throw new RequestError(409, "Files can't be attached here.");
  }
  const stored = await storeUpload(env, db, workspaceId, file, now);
  return { id: stored.id, fileName: stored.fileName, sizeBytes: stored.sizeBytes, contentType: stored.contentType };
}

/** The customer writes in the chat. Like every customer message it goes through addCustomerMessage: the inbox updates, rules run and the assignee, or the whole chat team while there is none, hears about it. */
export async function sendWidgetMessage(env: Env, db: Db, session: ChatSession, input: WidgetMessageInput, now: Date): Promise<WidgetChat> {
  const ticket = await loadChatTicket(db, session);
  if (hasEnded(ticket)) {
    throw new RequestError(409, "This chat has ended. Start a new one to keep talking.");
  }
  await addCustomerMessage(env, db, session.workspaceId, ticket.id, checkMessage(input), now);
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
  await publishLiveEvent(env, session.workspaceId, { type: "customer_typing", ticketId: ticket.id, typing });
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

const ALREADY_RATED = "You've already rated this conversation. Thank you!";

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
    throw new RequestError(409, ALREADY_RATED);
  }
  const comment = checkComment(rating.comment, settings.askForComment);
  const recorded = await recordRating(env, db, workspaceId, ticket.id, { score: rating.score, comment }, now);
  if (!recorded) {
    throw new RequestError(409, ALREADY_RATED);
  }
  return { ...chat, rated: true };
}
