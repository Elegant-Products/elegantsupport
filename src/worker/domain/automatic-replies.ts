import { and, eq, isNull } from "drizzle-orm";
import { replyGoesByEmail } from "../../shared/signature";
import type { Id, TicketSummary } from "../../shared/types";
import type { Db } from "../db/client";
import { emailMessages, messages, tickets } from "../db/schema";

/**
 * The one rule for replies the workspace sends by itself: the out-of-hours reply, a
 * rule's saved reply and the AI teammate's first answer. An agent's own reply never
 * asks.
 *
 * Anyone can type any address into the contact form or the widget, so a ticket from
 * there only gets an automatic email when its address is likely the writer's own: the
 * form or chat passed Turnstile, or the address has written in by email before.
 * Otherwise the helpdesk could be made to email strangers.
 */
export async function mayReplyAutomatically(db: Db, workspaceId: Id, ticket: TicketSummary): Promise<boolean> {
  // A reply in a chat that is still going appears in the chat, not in an inbox.
  if (!replyGoesByEmail(ticket.chat)) {
    return true;
  }
  if (ticket.channel === "email") {
    return true;
  }
  if (await passedTurnstile(db, workspaceId, ticket.id)) {
    return true;
  }
  return hasWrittenInByEmail(db, workspaceId, ticket.customerId);
}

async function passedTurnstile(db: Db, workspaceId: Id, ticketId: Id): Promise<boolean> {
  const row = await db.query.tickets.findFirst({
    columns: { turnstilePassed: true },
    where: and(eq(tickets.workspaceId, workspaceId), eq(tickets.id, ticketId)),
  });
  return row?.turnstilePassed === true;
}

/** An email that arrived from the customer's own address (not someone else on a thread), on any of their tickets. */
async function hasWrittenInByEmail(db: Db, workspaceId: Id, customerId: Id): Promise<boolean> {
  const found = await db
    .select({ id: emailMessages.id })
    .from(emailMessages)
    .innerJoin(messages, eq(messages.id, emailMessages.messageId))
    .where(
      and(
        eq(emailMessages.workspaceId, workspaceId),
        eq(emailMessages.direction, "inbound"),
        eq(messages.authorId, customerId),
        isNull(messages.senderEmail),
      ),
    )
    .limit(1);
  return found.length > 0;
}
