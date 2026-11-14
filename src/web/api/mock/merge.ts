import type { Message, Ticket, TicketRef } from "../../../shared/types";
import { ApiError } from "../client";
import { firstLine } from "../../../shared/message-preview";
import { appendMessage, currentAgent, findTicket } from "./store";

/**
 * Merging one ticket into another, as the Worker will: the source's messages
 * move into the target in time order, the source closes with a line saying
 * where they went, and the target gets a line saying what came in. It can't
 * be undone.
 */

function refOf(ticket: Ticket): TicketRef {
  return { id: ticket.id, number: ticket.number };
}

function oldestFirst(a: Message, b: Message): number {
  return a.createdAt.localeCompare(b.createdAt);
}

function isLiveChat(ticket: Ticket): boolean {
  return ticket.chat !== null && ticket.chat.status !== "ended";
}

function checkCanMerge(source: Ticket, target: Ticket): void {
  if (source.id === target.id) {
    throw new ApiError("A ticket can't be merged into itself.", 400);
  }
  if (source.customerId !== target.customerId) {
    throw new ApiError("Only tickets from the same customer can be merged.", 400);
  }
  if (source.trashedAt !== null || target.trashedAt !== null) {
    throw new ApiError("One of these tickets is in Trash. Restore it first.", 409);
  }
  if (source.mergedInto !== null || target.mergedInto !== null) {
    throw new ApiError("One of these tickets was already merged into another.", 409);
  }
  if (isLiveChat(source) || isLiveChat(target)) {
    throw new ApiError("End the live chat before merging it.", 409);
  }
}

/** The preview and time of the newest message the customer can see, after the move. */
function refreshListFields(ticket: Ticket): void {
  for (let index = ticket.messages.length - 1; index >= 0; index -= 1) {
    const message = ticket.messages[index];
    if (message.kind === "customer" || message.kind === "reply") {
      ticket.preview = firstLine(message.body);
      ticket.lastMessageAt = message.createdAt;
      return;
    }
  }
}

/** A ticket holds one rating: when both tickets were rated, the merged thread keeps the newer one, as the Worker does. */
function withOneRating(oldestFirstMessages: Message[]): Message[] {
  let newestRating: Message | null = null;
  for (const message of oldestFirstMessages) {
    if (message.event === "rated") {
      newestRating = message;
    }
  }
  const kept: Message[] = [];
  for (const message of oldestFirstMessages) {
    if (message.event !== "rated" || message === newestRating) {
      kept.push(message);
    }
  }
  return kept;
}

function moveMessages(source: Ticket, target: Ticket): void {
  const moved: Message[] = [];
  for (const message of source.messages) {
    moved.push({ ...message, ticketId: target.id });
  }
  target.messages = withOneRating([...target.messages, ...moved].sort(oldestFirst));
  source.messages = [];
  refreshListFields(target);
}

export function mergeTickets(sourceId: string, targetId: string): Ticket {
  const source = findTicket(sourceId);
  const target = findTicket(targetId);
  checkCanMerge(source, target);
  const me = currentAgent();

  moveMessages(source, target);
  const intoTarget = appendMessage(target, { kind: "event", authorId: me.id, authorName: me.name, body: "", event: "mergedFrom" });
  intoTarget.eventTicket = refOf(source);
  target.messageCount = target.messages.length;
  target.unread = target.unread || source.unread;

  const intoSource = appendMessage(source, { kind: "event", authorId: me.id, authorName: me.name, body: "", event: "mergedInto" });
  intoSource.eventTicket = refOf(target);
  source.status = "closed";
  source.snoozedUntil = null;
  source.mergedInto = refOf(target);
  return target;
}
