import { and, eq } from "drizzle-orm";
import type { Assignee, Id, TicketSummary, WebhookEvent } from "../../shared/types";
import type { Db } from "../db/client";
import { customers } from "../db/schema";
import type { SignedInMember } from "../env";
import { askForRating, closeWithoutRating, emitWebhookEvent, runAutomations } from "../hooks/automations";
import { notifyAgent, publishLiveEvent } from "../hooks/realtime";
import { scheduleSnoozeEnd } from "./snooze";

/**
 * What follows a change to a ticket, worked out from how it was before and after,
 * so every way of changing one (the ticket's header, a bulk action, a reply on a
 * closed ticket) has the same consequences: the rating request on close, the
 * "status changed" rules, webhooks, the assignee's notification, the snooze's
 * wake-up job, and the live event that refreshes every open dashboard.
 */

/** Who made the change, for the notification they cause. */
export interface Actor {
  id: Id;
  name: string;
}

/**
 * Who changes a ticket: a signed-in agent, or an automation rule acting for the
 * workspace. A rule's own change has every consequence an agent's has, except one:
 * it never sets off more rules, so two rules can't keep triggering each other.
 */
export interface TicketChanger {
  workspaceId: Id;
  actor: Actor;
  byRule: boolean;
}

export function agentChanger(member: SignedInMember): TicketChanger {
  return { workspaceId: member.workspace.id, actor: member.agent, byRule: false };
}

/** The part of every conversation webhook that describes the ticket and its customer. */
export async function conversationWebhookData(db: Db, workspaceId: Id, ticket: TicketSummary): Promise<Record<string, unknown>> {
  const customer = await db.query.customers.findFirst({
    columns: { email: true },
    where: and(eq(customers.workspaceId, workspaceId), eq(customers.id, ticket.customerId)),
  });
  return {
    conversation: { id: ticket.id, number: ticket.number, subject: ticket.subject, status: ticket.status, channel: ticket.channel },
    customer: { id: ticket.customerId, name: ticket.customerName, email: customer?.email ?? null },
  };
}

export async function emitConversationEvent(
  env: Env,
  db: Db,
  workspaceId: Id,
  event: WebhookEvent,
  ticket: TicketSummary,
  extra: Record<string, unknown>,
): Promise<void> {
  const data = await conversationWebhookData(db, workspaceId, ticket);
  await emitWebhookEvent(env, db, workspaceId, event, { ...data, ...extra });
}

function sameAssignee(a: Assignee, b: Assignee): boolean {
  if (a.kind === "agent" && b.kind === "agent") {
    return a.agentId === b.agentId;
  }
  return a.kind === b.kind;
}

/** Tags the ticket has now that it didn't have before. */
function addedTagIds(before: TicketSummary, after: TicketSummary): Id[] {
  const added: Id[] = [];
  for (const tagId of after.tagIds) {
    if (!before.tagIds.includes(tagId)) {
      added.push(tagId);
    }
  }
  return added;
}

/** A teammate hears that a ticket is now theirs, unless they assigned it to themselves. */
export async function tellNewAssignee(env: Env, db: Db, workspaceId: Id, ticket: TicketSummary, actor: Actor): Promise<void> {
  const assignee = ticket.assignee;
  if (assignee.kind !== "agent" || assignee.agentId === actor.id) {
    return;
  }
  await notifyAgent(env, db, workspaceId, {
    agentId: assignee.agentId,
    kind: "ticket_assigned",
    ticketId: ticket.id,
    title: `${actor.name} assigned you a ticket`,
    body: ticket.subject,
  });
}

async function afterStatusChange(env: Env, db: Db, changer: TicketChanger, before: TicketSummary, after: TicketSummary, wantsRating: boolean): Promise<void> {
  const workspaceId = changer.workspaceId;
  if (after.status === "closed" && wantsRating) {
    await askForRating(env, db, workspaceId, after.id);
  }
  if (after.status === "closed" && !wantsRating) {
    await closeWithoutRating(db, workspaceId, after.id);
  }
  if (!changer.byRule) {
    await runAutomations(env, db, workspaceId, "status_changed", after.id);
  }
  await emitConversationEvent(env, db, workspaceId, "conversation.status_changed", after, { change: { from: before.status, to: after.status } });
}

async function afterAssigneeChange(env: Env, db: Db, workspaceId: Id, after: TicketSummary, actor: Actor): Promise<void> {
  if (after.assignee.kind === "none") {
    return;
  }
  await emitConversationEvent(env, db, workspaceId, "conversation.assigned", after, { assignee: after.assignee });
  await tellNewAssignee(env, db, workspaceId, after, actor);
}

/** What follows a saved change. `wantsRating` counts only when the change closed the ticket: false leaves its customer without a rating email. */
export async function afterTicketChange(
  env: Env,
  db: Db,
  changer: TicketChanger,
  before: TicketSummary,
  after: TicketSummary,
  now: Date,
  wantsRating = true,
): Promise<void> {
  const workspaceId = changer.workspaceId;
  if (after.status !== before.status) {
    await afterStatusChange(env, db, changer, before, after, wantsRating);
  }
  if (!sameAssignee(before.assignee, after.assignee)) {
    await afterAssigneeChange(env, db, workspaceId, after, changer.actor);
  }
  for (const tagId of addedTagIds(before, after)) {
    await emitConversationEvent(env, db, workspaceId, "conversation.tag_added", after, { tagId });
  }
  const snoozeChanged = after.snoozedUntil !== before.snoozedUntil;
  if (snoozeChanged && after.snoozedUntil !== null) {
    await scheduleSnoozeEnd(db, workspaceId, after.id, after.snoozedUntil, now);
  }
  await publishLiveEvent(env, workspaceId, { type: "ticket_changed", ticketId: after.id });
}
