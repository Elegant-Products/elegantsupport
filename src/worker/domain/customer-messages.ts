import { and, eq } from "drizzle-orm";
import { stripMarkdown } from "../../shared/markdown";
import { firstLine } from "../../shared/message-preview";
import type { Id, NotificationKind, TicketSummary } from "../../shared/types";
import { runTogether, type Db, type Statement } from "../db/client";
import { customers, tickets } from "../db/schema";
import { runAutomations } from "../hooks/automations";
import { notifyAgent, publishLiveEvent } from "../hooks/realtime";
import { notifyAnsweringAgents } from "./chat-team";
import { endSnooze } from "./snooze";
import { emitConversationEvent } from "./ticket-effects";
import { getTicketSummary } from "./ticket-records";
import { statusColumns } from "./ticket-status";
import { addEvent, addThreadMessage, findUploadedFiles } from "./thread";

/**
 * A message from a ticket's customer, by email or from the website widget. Every
 * customer message is saved by saveCustomerMessage and then announced by
 * announceCustomerMessage (addCustomerMessage does both), so a reply to a closed ticket
 * always reopens it, a reply to a snoozed one always brings it back early, and every
 * reply after the first message runs the "customer replied" rules. A message also
 * ends the customer's "is typing" in a chat.
 */

export interface CustomerMessageInput {
  body: string;
  /** Files already stored for this message (attachments rows with no message yet). */
  attachmentIds: Id[];
  /** Who an email came from; null from the widget, whose chat token is the customer's own. */
  sender: EmailSender | null;
}

export interface EmailSender {
  /** Lower-cased. */
  email: string;
  /** Empty when the email named none. */
  name: string;
}

/**
 * Who the thread says wrote the message. An email from another address than the
 * customer's (someone else on the thread, or a forged From) stays in the ticket under
 * its sender's own name, with the address kept as senderEmail, so nobody mistakes it for
 * the customer's.
 */
async function authorOf(db: Db, workspaceId: Id, ticket: TicketSummary, sender: EmailSender | null): Promise<{ name: string; senderEmail: string | null }> {
  const customerWrote = { name: ticket.customerName, senderEmail: null };
  if (sender === null) {
    return customerWrote;
  }
  const customer = await db.query.customers.findFirst({
    where: and(eq(customers.workspaceId, workspaceId), eq(customers.id, ticket.customerId)),
    columns: { email: true },
  });
  if (customer && customer.email.toLowerCase() === sender.email.toLowerCase()) {
    return customerWrote;
  }
  return { name: sender.name || sender.email, senderEmail: sender.email };
}

/** A merged ticket's conversation goes on in the ticket it was merged into. */
function ticketThatTakesMessages(ticket: TicketSummary): Id {
  if (ticket.mergedInto !== null) {
    return ticket.mergedInto.id;
  }
  return ticket.id;
}

function reopenStatements(db: Db, workspaceId: Id, ticket: TicketSummary, now: Date): Statement[] {
  const reopen = db
    .update(tickets)
    .set(statusColumns("open", now))
    .where(and(eq(tickets.workspaceId, workspaceId), eq(tickets.id, ticket.id)));
  const event = addEvent(db, workspaceId, { ticketId: ticket.id, event: "reopened", authorId: ticket.customerId, authorName: ticket.customerName }, now);
  return [reopen, ...event];
}

/**
 * The assignee hears about the message: that it reopened their ticket, or just that it came in.
 * The bell and push show its first line; the email has all of it.
 * A chat nobody has taken has a customer waiting, so everyone who answers chats hears instead,
 * but not by email: that would be one to each of them for every line the customer types.
 */
async function tellAgents(env: Env, db: Db, workspaceId: Id, ticket: TicketSummary, authorName: string, body: string, reopened: boolean): Promise<void> {
  const { assignee } = ticket;
  const isUntakenChat = ticket.channel === "chat" && assignee.kind === "none";
  if (assignee.kind !== "agent" && !isUntakenChat) {
    return;
  }
  let kind: NotificationKind = "customer_message";
  let title = `${authorName} replied`;
  if (reopened) {
    kind = "ticket_reopened";
    title = `${authorName} replied to a closed ticket`;
  }
  const notification = { kind, ticketId: ticket.id, title, body: firstLine(body), emailBody: stripMarkdown(body).trim() };
  if (assignee.kind === "agent") {
    await notifyAgent(env, db, workspaceId, { ...notification, agentId: assignee.agentId });
    return;
  }
  await notifyAnsweringAgents(env, db, workspaceId, { ...notification, withoutEmail: true });
}

/** A saved customer message, with what announceCustomerMessage needs to know about the ticket before it. */
export interface SavedCustomerMessage {
  messageId: Id;
  /** The ticket that took the message, as it was before. */
  ticket: TicketSummary;
  authorName: string;
  body: string;
  reopened: boolean;
  isReply: boolean;
}

/** Adds the customer's message to the ticket (or the one it was merged into), then runs what follows. Returns the message's id. */
export async function addCustomerMessage(env: Env, db: Db, workspaceId: Id, ticketId: Id, input: CustomerMessageInput, now: Date): Promise<Id> {
  const saved = await saveCustomerMessage(db, workspaceId, ticketId, input, now);
  await announceCustomerMessage(env, db, workspaceId, saved);
  return saved.messageId;
}

/**
 * Saves the message and its effects on the ticket, without running rules or telling
 * anyone. An email's caller keeps the original email in between, so the rules can see
 * the customer wrote in by email (inbound-email.ts).
 */
export async function saveCustomerMessage(db: Db, workspaceId: Id, ticketId: Id, input: CustomerMessageInput, now: Date): Promise<SavedCustomerMessage> {
  const addressed = await getTicketSummary(db, workspaceId, ticketId);
  const ticket = await getTicketSummary(db, workspaceId, ticketThatTakesMessages(addressed));
  const files = await findUploadedFiles(db, workspaceId, input.attachmentIds);
  const isReply = ticket.messageCount > 0;
  const reopens = ticket.status === "closed";
  const author = await authorOf(db, workspaceId, ticket, input.sender);

  const added = addThreadMessage(
    db,
    workspaceId,
    {
      ticketId: ticket.id,
      kind: "customer",
      authorId: ticket.customerId,
      authorName: author.name,
      body: input.body,
      signature: null,
      senderEmail: author.senderEmail,
      files,
    },
    now,
  );
  const statements: Statement[] = [...added.statements];
  statements.push(
    db
      .update(tickets)
      .set({ unread: true, chatCustomerTyping: false })
      .where(and(eq(tickets.workspaceId, workspaceId), eq(tickets.id, ticket.id))),
  );
  if (reopens) {
    statements.push(...reopenStatements(db, workspaceId, ticket, now));
  }
  if (ticket.snoozedUntil !== null) {
    statements.push(...endSnooze(db, workspaceId, ticket.id, now));
  }
  await runTogether(db, statements);
  return { messageId: added.messageId, ticket, authorName: author.name, body: input.body, reopened: reopens, isReply };
}

/** Runs the rules a saved message sets off, emits its webhook events and tells its agents and open dashboards. */
export async function announceCustomerMessage(env: Env, db: Db, workspaceId: Id, saved: SavedCustomerMessage): Promise<void> {
  const before = saved.ticket;
  const after = await getTicketSummary(db, workspaceId, before.id);
  if (saved.reopened) {
    await runAutomations(env, db, workspaceId, "status_changed", before.id);
    await emitConversationEvent(env, db, workspaceId, "conversation.status_changed", after, { change: { from: before.status, to: after.status } });
  }
  if (saved.isReply) {
    await runAutomations(env, db, workspaceId, "customer_replied", before.id);
    await emitConversationEvent(env, db, workspaceId, "conversation.customer_replied", after, { messageId: saved.messageId });
  }
  await tellAgents(env, db, workspaceId, after, saved.authorName, saved.body, saved.reopened);
  await publishLiveEvent(env, workspaceId, { type: "ticket_changed", ticketId: before.id });
}
