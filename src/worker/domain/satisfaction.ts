import { and, desc, eq, isNull } from "drizzle-orm";
import { SATISFACTION_DELAY_HOURS } from "../../shared/satisfaction";
import type { CustomerRating, Id, SatisfactionRating, SatisfactionSettings } from "../../shared/types";
import { runTogether, type Db } from "../db/client";
import { customers, messages, tickets } from "../db/schema";
import { notifyAgent, publishLiveEvent, type AgentNotification } from "../hooks/realtime";
import { notFound, RequestError } from "../lib/errors";
import { addRatingEvent } from "./thread";
import { emitConversationEvent } from "./ticket-effects";
import { getTicketSummary } from "./ticket-records";
import { readSettingsDocument, writeSettingsDocument } from "./workspace-settings";

/**
 * Satisfaction ratings. A rating is a "rated" event in its ticket's thread, as in the
 * mock, so the thread, the customer's page and the cloud's CSAT report all read the
 * same rows. Each conversation is rated once. Asking (the email and its links) is in
 * rating-requests.ts.
 */

const MAX_QUESTION_LENGTH = 120;

const DEFAULT_SATISFACTION: SatisfactionSettings = {
  enabled: true,
  question: "How would you rate the help you received?",
  askForComment: true,
  delayHours: 24,
};

export async function getSatisfactionSettings(db: Db, workspaceId: Id): Promise<SatisfactionSettings> {
  const saved = await readSettingsDocument<SatisfactionSettings>(db, workspaceId, "satisfaction");
  return saved ?? DEFAULT_SATISFACTION;
}

/** Saves the fields given; the rest stay as saved now. */
export async function saveSatisfactionSettings(db: Db, workspaceId: Id, changes: Partial<SatisfactionSettings>, now: Date): Promise<SatisfactionSettings> {
  const input: SatisfactionSettings = { ...(await getSatisfactionSettings(db, workspaceId)), ...changes };
  const question = input.question.trim();
  if (input.enabled && question === "") {
    throw new RequestError(400, "Write the question customers are asked.");
  }
  if (question.length > MAX_QUESTION_LENGTH) {
    throw new RequestError(400, `Keep the question to ${MAX_QUESTION_LENGTH} characters.`);
  }
  if (!SATISFACTION_DELAY_HOURS.includes(input.delayHours)) {
    throw new RequestError(400, "Pick when the email goes out from the list.");
  }
  const settings: SatisfactionSettings = { enabled: input.enabled, question, askForComment: input.askForComment, delayHours: input.delayHours };
  await writeSettingsDocument(db, workspaceId, "satisfaction", settings, now);
  return settings;
}

// ---------- Reading ratings ----------

/** The ticket's rating event, newest first if there were ever two. Null while it isn't rated. */
export async function findRatingEvent(db: Db, workspaceId: Id, ticketId: Id) {
  return db.query.messages.findFirst({
    where: and(eq(messages.workspaceId, workspaceId), eq(messages.ticketId, ticketId), eq(messages.event, "rated")),
    orderBy: desc(messages.createdAt),
  });
}

/** The customer's ratings, newest first, one per conversation. Conversations in Trash are left out. */
export async function listCustomerRatings(db: Db, workspaceId: Id, customerId: Id): Promise<CustomerRating[]> {
  const customer = await db.query.customers.findFirst({ where: and(eq(customers.workspaceId, workspaceId), eq(customers.id, customerId)) });
  if (!customer) {
    throw notFound("customer");
  }
  const rows = await db
    .select({ message: messages, ticket: tickets })
    .from(messages)
    .innerJoin(tickets, eq(tickets.id, messages.ticketId))
    .where(and(eq(messages.workspaceId, workspaceId), eq(messages.event, "rated"), eq(tickets.customerId, customerId), isNull(tickets.trashedAt)))
    .orderBy(desc(messages.createdAt));
  const ratings: CustomerRating[] = [];
  const seenTickets = new Set<Id>();
  for (const { message, ticket } of rows) {
    if (message.ratingScore === null || seenTickets.has(ticket.id)) {
      continue;
    }
    seenTickets.add(ticket.id);
    ratings.push({
      score: message.ratingScore,
      comment: message.ratingComment ?? "",
      ticketId: ticket.id,
      ticketNumber: ticket.number,
      ticketSubject: ticket.subject,
      ticketStatus: ticket.status,
      ticketSnoozedUntil: ticket.snoozedUntil,
      ratedAt: message.createdAt,
    });
  }
  return ratings;
}

// ---------- Recording a rating ----------

export type RatingRefusal = "notClosed" | "alreadyRated" | "ratingsOff";

/** Why a ticket can't be rated right now, or null when it can: ratings are on, it is closed and not in Trash, and nobody rated it yet. */
export async function ratingRefusal(db: Db, workspaceId: Id, ticketId: Id): Promise<RatingRefusal | null> {
  const settings = await getSatisfactionSettings(db, workspaceId);
  if (!settings.enabled) {
    return "ratingsOff";
  }
  const ticket = await db.query.tickets.findFirst({ where: and(eq(tickets.workspaceId, workspaceId), eq(tickets.id, ticketId)) });
  if (!ticket || ticket.status !== "closed" || ticket.trashedAt !== null) {
    return "notClosed";
  }
  if (await findRatingEvent(db, workspaceId, ticketId)) {
    return "alreadyRated";
  }
  return null;
}

type TicketRow = typeof tickets.$inferSelect;

/** A Bad rating is worth a look, so the assignee hears about it, with the customer's comment when there is one. Null for other scores and unassigned tickets. */
export function badRatingNotification(ticket: TicketRow, customerName: string, rating: SatisfactionRating): AgentNotification | null {
  if (rating.score !== "bad" || ticket.assigneeKind !== "agent" || ticket.assigneeAgentId === null) {
    return null;
  }
  let body = ticket.subject;
  if (rating.comment !== "") {
    body = rating.comment;
  }
  return { agentId: ticket.assigneeAgentId, kind: "rating_bad", ticketId: ticket.id, title: `${customerName} rated the conversation Bad`, body };
}

/**
 * Adds the customer's rating to the thread as a "rated" event, then tells the
 * dashboards, queues the conversation.rated webhook and, for Bad, the assignee. The
 * rating email's page and the widget both record through here. The caller checks
 * ratingRefusal (or its own rules) first; a rating that lands second anyway, sent at
 * the same moment, isn't added and returns false, with nothing else done.
 */
export async function recordRating(env: Env, db: Db, workspaceId: Id, ticketId: Id, rating: SatisfactionRating, now: Date): Promise<boolean> {
  const ticket = await db.query.tickets.findFirst({ where: and(eq(tickets.workspaceId, workspaceId), eq(tickets.id, ticketId)) });
  if (!ticket) {
    throw notFound("ticket");
  }
  const customer = await db.query.customers.findFirst({ where: eq(customers.id, ticket.customerId) });
  const customerName = customer?.name ?? "";
  const added = addRatingEvent(db, workspaceId, { ticketId, customerId: ticket.customerId, customerName, score: rating.score, comment: rating.comment }, now);
  await runTogether(db, added.statements);
  const event = await findRatingEvent(db, workspaceId, ticketId);
  if (!event || event.id !== added.messageId) {
    return false;
  }
  await publishLiveEvent(env, workspaceId, { type: "ticket_changed", ticketId });
  await emitConversationEvent(env, db, workspaceId, "conversation.rated", await getTicketSummary(db, workspaceId, ticketId), { rating });
  const notification = badRatingNotification(ticket, customerName, rating);
  if (notification) {
    await notifyAgent(env, db, workspaceId, notification);
  }
  return true;
}

/** The comment a customer adds after rating, on the same "rated" event. */
export async function addRatingComment(env: Env, db: Db, workspaceId: Id, ticketId: Id, comment: string): Promise<void> {
  const event = await findRatingEvent(db, workspaceId, ticketId);
  if (!event) {
    throw notFound("rating");
  }
  await db.update(messages).set({ ratingComment: comment }).where(eq(messages.id, event.id));
  await publishLiveEvent(env, workspaceId, { type: "ticket_changed", ticketId });
}
