import { and, eq } from "drizzle-orm";
import type { Id, LiveChat, Ticket, TicketSummary } from "../../shared/types";
import { runTogether, type Db, type Statement } from "../db/client";
import { tickets } from "../db/schema";
import type { SignedInMember } from "../env";
import { publishLiveEvent } from "../hooks/realtime";
import { RequestError } from "../lib/errors";
import type { Actor } from "./ticket-effects";
import { addEvent } from "./thread";
import { getFullTicket, getTicketSummary } from "./ticket-records";
import { checkNotMerged } from "./tickets";

/** The live side of a chat ticket, from the dashboard. The customer's side is widget-chat.ts. */

/** Ends a waiting or active chat: the customer goes offline and sees "Chat ended" in the thread. Later replies go by email. */
export function endChat(db: Db, workspaceId: Id, actor: Actor, ticketId: Id, now: Date): Statement[] {
  const markEnded = db
    .update(tickets)
    .set({ chatStatus: "ended", chatWaitingSince: null, chatCustomerOnline: false, chatCustomerTyping: false })
    .where(and(eq(tickets.workspaceId, workspaceId), eq(tickets.id, ticketId)));
  const event = addEvent(db, workspaceId, { ticketId, event: "ended", authorId: actor.id, authorName: actor.name }, now);
  return [markEnded, ...event];
}

function chatOf(ticket: TicketSummary): LiveChat {
  if (!ticket.chat) {
    throw new RequestError(400, "This ticket isn't a live chat.");
  }
  return ticket.chat;
}

const ALREADY_JOINED = "Someone has already joined this chat.";

/**
 * Joins a waiting chat: it's assigned to the signed-in agent and the customer sees
 * that they joined. Two agents can press Accept at once, so the change only lands
 * while the chat is still waiting; the one who comes second is told someone joined.
 */
export async function acceptChat(env: Env, db: Db, member: SignedInMember, ticketId: Id, now: Date): Promise<Ticket> {
  const workspaceId = member.workspace.id;
  const current = await getTicketSummary(db, workspaceId, ticketId);
  checkNotMerged(current);
  if (chatOf(current).status !== "waiting") {
    throw new RequestError(409, ALREADY_JOINED);
  }
  const claimed = await db
    .update(tickets)
    .set({ chatStatus: "active", chatWaitingSince: null, assigneeKind: "agent", assigneeAgentId: member.agent.id })
    .where(and(eq(tickets.workspaceId, workspaceId), eq(tickets.id, ticketId), eq(tickets.chatStatus, "waiting")))
    .returning({ id: tickets.id });
  if (claimed.length === 0) {
    throw new RequestError(409, ALREADY_JOINED);
  }
  await runTogether(db, addEvent(db, workspaceId, { ticketId, event: "joined", authorId: member.agent.id, authorName: member.agent.name }, now));
  await publishLiveEvent(env, workspaceId, { type: "ticket_changed", ticketId });
  return getFullTicket(db, workspaceId, ticketId);
}

/** Ends a chat from the dashboard. */
export async function endChatByAgent(env: Env, db: Db, member: SignedInMember, ticketId: Id, now: Date): Promise<Ticket> {
  const workspaceId = member.workspace.id;
  const current = await getTicketSummary(db, workspaceId, ticketId);
  checkNotMerged(current);
  if (chatOf(current).status === "ended") {
    throw new RequestError(409, "This chat has already ended.");
  }
  await runTogether(db, endChat(db, workspaceId, { id: member.agent.id, name: member.agent.name }, ticketId, now));
  await publishLiveEvent(env, workspaceId, { type: "ticket_changed", ticketId });
  return getFullTicket(db, workspaceId, ticketId);
}
