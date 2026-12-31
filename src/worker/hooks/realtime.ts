import type { Id, LiveEvent, NotificationKind } from "../../shared/types";
import { findMemberships } from "../auth/memberships";
import type { Db } from "../db/client";
import { queueNotificationEmail } from "../domain/notification-emails";
import { deliverNotification, findRecipient, type Delivered, type Recipient } from "../domain/notifications";
import { pushToAgent } from "../domain/push";

/**
 * Realtime, called by every other area. Owned by the realtime area; everyone else
 * only calls these. The workspace's Durable Object (realtime/workspace-realtime.ts)
 * does the sending.
 */

function realtimeOf(env: Env, workspaceId: Id) {
  return env.REALTIME.getByName(workspaceId);
}

/** Closes a deleted workspace's open connections and deletes its realtime storage. */
export async function forgetWorkspaceRealtime(env: Env, workspaceId: Id): Promise<void> {
  await realtimeOf(env, workspaceId).forgetWorkspace();
}

/** Tells every open dashboard in the workspace that something changed. */
export async function publishLiveEvent(env: Env, workspaceId: Id, event: LiveEvent): Promise<void> {
  await realtimeOf(env, workspaceId).publish(event, null);
}

/** Tells one teammate's open dashboards that something of theirs changed. */
export async function publishLiveEventToAgent(env: Env, workspaceId: Id, agentId: Id, event: LiveEvent): Promise<void> {
  await realtimeOf(env, workspaceId).publish(event, agentId);
}

/** The customer has this live chat open on the website right now, so they see a reply there. */
export async function isCustomerInChat(env: Env, workspaceId: Id, ticketId: Id): Promise<boolean> {
  return realtimeOf(env, workspaceId).isChatOpen(ticketId);
}

export interface AgentNotification {
  agentId: Id;
  kind: NotificationKind;
  ticketId: Id;
  title: string;
  body: string;
  /** What the email says instead of `body`, like the whole message where the bell shows its first line. */
  emailBody?: string;
  /** Never sent by email, whatever the agent's preferences say. */
  withoutEmail?: boolean;
}

/**
 * Sends one notification to one agent, through the channels their notification
 * preferences allow: the bell (stored in D1), email (after a few minutes, unless they
 * see the ticket first: domain/notification-emails.ts), a push notification to each device
 * they turned push on for, and the live event that updates the bell and plays the sound.
 * Their dashboard may be on another of their workspaces, so those hear of it too.
 * An agent who isn't active gets nothing.
 */
export async function notifyAgent(env: Env, db: Db, workspaceId: Id, notification: AgentNotification): Promise<void> {
  const recipient = await findRecipient(db, workspaceId, notification.agentId);
  if (!recipient) {
    return;
  }
  const delivered = await deliverNotification(db, workspaceId, recipient, notification, new Date());
  if (delivered.channels.email && !notification.withoutEmail) {
    const { kind, title, body, createdAt } = delivered.notification;
    const alert = { kind, title, body: notification.emailBody ?? body, createdAt };
    await queueNotificationEmail(db, workspaceId, notification.agentId, notification.ticketId, alert);
  }
  const { delivery } = delivered;
  if (delivery.push) {
    const { title, body, ticketId } = delivered.notification;
    await pushToAgent(env, db, workspaceId, notification.agentId, { title, body, ticketId });
  }
  // The desktop app shows the push kinds itself, from this event.
  const reachesDashboard = delivery.inApp || delivery.sound || delivery.push;
  if (reachesDashboard) {
    const event: LiveEvent = { type: "notification_created", notification: delivered.notification, delivery };
    await realtimeOf(env, workspaceId).publish(event, notification.agentId);
    await tellOtherWorkspaces(env, db, workspaceId, recipient, delivered);
  }
}

/** The same alert for the person's dashboards that are open on another of their workspaces, naming this one. */
async function tellOtherWorkspaces(env: Env, db: Db, workspaceId: Id, recipient: Recipient, delivered: Delivered): Promise<void> {
  const memberships = await findMemberships(db, recipient.userId);
  const here = memberships.find((member) => member.workspace.id === workspaceId);
  if (!here) {
    return;
  }
  const event: LiveEvent = {
    type: "notification_elsewhere",
    workspaceName: here.workspace.name,
    notification: delivered.notification,
    delivery: delivered.delivery,
  };
  const sending: Promise<void>[] = [];
  for (const member of memberships) {
    if (member !== here) {
      sending.push(realtimeOf(env, member.workspace.id).publishUnstored(event, member.agent.id));
    }
  }
  await Promise.all(sending);
}
