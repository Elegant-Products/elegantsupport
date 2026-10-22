import { and, eq } from "drizzle-orm";
import { firstLine } from "../../shared/message-preview";
import type { Id, NotificationKind, TicketSummary } from "../../shared/types";
import { runTogether, type Db, type Statement } from "../db/client";
import { tickets } from "../db/schema";
import { runAutomations } from "../hooks/automations";
import { notifyAgent, publishLiveEvent } from "../hooks/realtime";
import { endSnooze } from "./snooze";
import { emitConversationEvent } from "./ticket-effects";
import { getTicketSummary } from "./ticket-records";
import { statusColumns } from "./ticket-status";
import { addEvent, addThreadMessage, findUploadedFiles } from "./thread";

/**
 * A message from a ticket's customer, by email or from the website widget. Every
 * customer message comes through addCustomerMessage, so a reply to a closed ticket
 * always reopens it, a reply to a snoozed one always brings it back early, and every
 * reply after the first message runs the "customer replied" rules. A message also
 * ends the customer's "is typing" in a chat.
 */

export interface CustomerMessageInput {
  body: string;
  /** Files already stored for this message (attachments rows with no message yet). */
  attachmentIds: Id[];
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

/** The assignee hears about the message: that it reopened their ticket, or just that it came in. */
async function tellAssignee(env: Env, db: Db, workspaceId: Id, ticket: TicketSummary, body: string, reopened: boolean): Promise<void> {
  if (ticket.assignee.kind !== "agent") {
    return;
  }
  let kind: NotificationKind = "customer_message";
  let title = `${ticket.customerName} replied`;
  if (reopened) {
    kind = "ticket_reopened";
    title = `${ticket.customerName} replied to a closed ticket`;
  }
  await notifyAgent(env, db, workspaceId, { agentId: ticket.assignee.agentId, kind, ticketId: ticket.id, title, body: firstLine(body) });
}

/** Adds the customer's message to the ticket (or the one it was merged into) and returns the message's id. */
export async function addCustomerMessage(env: Env, db: Db, workspaceId: Id, ticketId: Id, input: CustomerMessageInput, now: Date): Promise<Id> {
  const addressed = await getTicketSummary(db, workspaceId, ticketId);
  const ticket = await getTicketSummary(db, workspaceId, ticketThatTakesMessages(addressed));
  const files = await findUploadedFiles(db, workspaceId, input.attachmentIds);
  const isReply = ticket.messageCount > 0;
  const reopens = ticket.status === "closed";

  const added = addThreadMessage(
    db,
    workspaceId,
    { ticketId: ticket.id, kind: "customer", authorId: ticket.customerId, authorName: ticket.customerName, body: input.body, signature: null, files },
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

  const after = await getTicketSummary(db, workspaceId, ticket.id);
  if (reopens) {
    await runAutomations(env, db, workspaceId, "status_changed", ticket.id);
    await emitConversationEvent(env, db, workspaceId, "conversation.status_changed", after, { change: { from: ticket.status, to: after.status } });
  }
  if (isReply) {
    await runAutomations(env, db, workspaceId, "customer_replied", ticket.id);
    await emitConversationEvent(env, db, workspaceId, "conversation.customer_replied", after, { messageId: added.messageId });
  }
  await tellAssignee(env, db, workspaceId, after, input.body, reopens);
  await publishLiveEvent(env, workspaceId, { type: "ticket_changed", ticketId: ticket.id });
  return added.messageId;
}
