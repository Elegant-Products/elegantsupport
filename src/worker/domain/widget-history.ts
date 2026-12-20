import { and, desc, eq, isNull, or, type SQL } from "drizzle-orm";
import type {
  Id,
  TicketChannel,
  TicketStatus,
  WidgetChatSession,
  WidgetConversation,
  WidgetConversationSummary,
  WidgetMessageInput,
  WidgetVisitorHistory,
} from "../../shared/types";
import { runTogether, type Db } from "../db/client";
import { customers, tickets } from "../db/schema";
import { RequestError } from "../lib/errors";
import { addCustomerMessage } from "./customer-messages";
import type { StoredFile } from "./files";
import { createChatSession } from "./widget-access";
import { checkMessage, getWidgetChat, readWidgetAttachment, readWidgetThread } from "./widget-chat";
import type { WidgetVisitor } from "./widget-visitors";

/**
 * A returning visitor's conversations in the website widget: the list, one
 * conversation, a reply to it, and picking a live chat up again. A visitor sees the
 * tickets their browser started, and once they've confirmed an address with a code
 * (widget-visitors.ts), every ticket of that address. Trashed tickets, and tickets
 * merged into another, never show; the one they were merged into does.
 */

/** Plenty for one person's history with a workspace; the oldest beyond it don't show. */
const MAX_CONVERSATIONS = 100;

/** The customer the visitor confirmed they are, or null. */
async function confirmedCustomerId(db: Db, visitor: WidgetVisitor): Promise<Id | null> {
  if (!visitor.verifiedEmail) {
    return null;
  }
  const customer = await db.query.customers.findFirst({
    columns: { id: true },
    where: and(eq(customers.workspaceId, visitor.workspaceId), eq(customers.email, visitor.verifiedEmail)),
  });
  return customer?.id ?? null;
}

/** The visitor's tickets: their browser's, and their confirmed address's. */
async function visitorsTickets(db: Db, visitor: WidgetVisitor): Promise<SQL | undefined> {
  const whose: SQL[] = [eq(tickets.widgetVisitorId, visitor.id)];
  const customerId = await confirmedCustomerId(db, visitor);
  if (customerId) {
    whose.push(eq(tickets.customerId, customerId));
  }
  return and(eq(tickets.workspaceId, visitor.workspaceId), isNull(tickets.trashedAt), isNull(tickets.mergedIntoTicketId), or(...whose));
}

const summaryColumns = {
  id: tickets.id,
  number: tickets.number,
  subject: tickets.subject,
  channel: tickets.channel,
  status: tickets.status,
  chatStatus: tickets.chatStatus,
  preview: tickets.preview,
  lastMessageAt: tickets.lastMessageAt,
};

interface SummaryRow {
  id: Id;
  number: number;
  subject: string;
  channel: TicketChannel;
  status: TicketStatus;
  chatStatus: "waiting" | "active" | "ended" | null;
  preview: string;
  lastMessageAt: string;
}

function toSummary(row: SummaryRow): WidgetConversationSummary {
  const chatOpen = row.chatStatus === "waiting" || row.chatStatus === "active";
  return {
    id: row.id,
    number: row.number,
    subject: row.subject,
    channel: row.channel,
    closed: row.status === "closed",
    chatOpen,
    preview: row.preview,
    lastMessageAt: row.lastMessageAt,
  };
}

export async function listVisitorConversations(db: Db, visitor: WidgetVisitor): Promise<WidgetVisitorHistory> {
  const rows = await db
    .select(summaryColumns)
    .from(tickets)
    .where(await visitorsTickets(db, visitor))
    .orderBy(desc(tickets.lastMessageAt), desc(tickets.id))
    .limit(MAX_CONVERSATIONS);
  const conversations: WidgetConversationSummary[] = [];
  for (const row of rows) {
    conversations.push(toSummary(row));
  }
  return { verifiedEmail: visitor.verifiedEmail, conversations };
}

/** One of the visitor's tickets, or a 404, so nobody learns a ticket exists that isn't theirs. */
async function findVisitorTicket(db: Db, visitor: WidgetVisitor, ticketId: Id): Promise<WidgetConversationSummary> {
  const rows = await db
    .select(summaryColumns)
    .from(tickets)
    .where(and(eq(tickets.id, ticketId), await visitorsTickets(db, visitor)))
    .limit(1);
  const row = rows[0];
  if (!row) {
    throw new RequestError(404, "This conversation isn't available.");
  }
  return toSummary(row);
}

export async function getVisitorConversation(db: Db, visitor: WidgetVisitor, ticketId: Id): Promise<WidgetConversation> {
  const summary = await findVisitorTicket(db, visitor, ticketId);
  const thread = await readWidgetThread(db, visitor.workspaceId, summary.id);
  return { summary, lines: thread.lines };
}

/** A file in one of the visitor's conversations. */
export async function readVisitorAttachment(env: Env, db: Db, visitor: WidgetVisitor, ticketId: Id, attachmentId: Id): Promise<StoredFile> {
  const summary = await findVisitorTicket(db, visitor, ticketId);
  return readWidgetAttachment(env, db, visitor.workspaceId, summary.id, attachmentId);
}

/**
 * The visitor writes again in an old conversation. Like every customer message it goes
 * through addCustomerMessage: a closed ticket opens again and the assignee hears about it.
 * A chat that's still open is picked up instead (resumeVisitorChat), so its replies arrive live.
 */
export async function replyToVisitorConversation(
  env: Env,
  db: Db,
  visitor: WidgetVisitor,
  ticketId: Id,
  input: WidgetMessageInput,
  now: Date,
): Promise<WidgetConversation> {
  const summary = await findVisitorTicket(db, visitor, ticketId);
  if (summary.chatOpen) {
    throw new RequestError(409, "This chat is still open. Pick it up to keep talking.");
  }
  await addCustomerMessage(env, db, visitor.workspaceId, summary.id, checkMessage(input), now);
  return getVisitorConversation(db, visitor, summary.id);
}

/** A live chat still open after the page was left: a new chat token for it, so the widget's chat screen carries on. */
export async function resumeVisitorChat(db: Db, visitor: WidgetVisitor, visitorToken: string, ticketId: Id, now: Date): Promise<WidgetChatSession> {
  const summary = await findVisitorTicket(db, visitor, ticketId);
  if (!summary.chatOpen) {
    throw new RequestError(409, "This chat has ended. Write a reply instead.");
  }
  const session = await createChatSession(db, visitor.workspaceId, summary.id, now);
  await runTogether(db, [session.statement]);
  const chat = await getWidgetChat(db, { workspaceId: visitor.workspaceId, ticketId: summary.id });
  return { token: session.token, chat, visitorToken };
}
