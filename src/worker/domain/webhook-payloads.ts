import { and, eq } from "drizzle-orm";
import type { Id, TicketChannel, TicketStatus } from "../../shared/types";
import type { Db } from "../db/client";
import { customers, tickets } from "../db/schema";

/**
 * The `data` of a webhook event about a conversation: the conversation and its
 * customer, the same shape for every event, plus what the event adds (the status
 * change, the assignee, the tag, the rating). Every area that emits an event about a
 * ticket builds it here, so receivers always get one shape.
 */

export interface WebhookConversation {
  id: Id;
  number: number;
  subject: string;
  status: TicketStatus;
  channel: TicketChannel;
}

export interface WebhookCustomer {
  id: Id;
  name: string;
  email: string;
}

export interface ConversationEventData {
  conversation: WebhookConversation;
  customer: WebhookCustomer;
  [extra: string]: unknown;
}

/** Null when the ticket isn't in the workspace (it was deleted for good in the meantime). */
export async function conversationEventData(db: Db, workspaceId: Id, ticketId: Id, extra: Record<string, unknown> = {}): Promise<ConversationEventData | null> {
  const [row] = await db
    .select({ ticket: tickets, customer: customers })
    .from(tickets)
    .innerJoin(customers, eq(customers.id, tickets.customerId))
    .where(and(eq(tickets.workspaceId, workspaceId), eq(tickets.id, ticketId)))
    .limit(1);
  if (!row) {
    return null;
  }
  const { ticket, customer } = row;
  return {
    conversation: { id: ticket.id, number: ticket.number, subject: ticket.subject, status: ticket.status, channel: ticket.channel },
    customer: { id: customer.id, name: customer.name, email: customer.email },
    ...extra,
  };
}
