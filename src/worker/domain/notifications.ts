import { and, desc, eq, inArray, isNull } from "drizzle-orm";
import { channelsFor, deliveryFor } from "../../shared/notification-preferences";
import type { AgentAvailability, AgentPreferences, Id, Notification, NotificationChannels, NotificationDelivery, NotificationKind } from "../../shared/types";
import { chunkIds, runTogether, type Db, type Statement } from "../db/client";
import { agents, notifications, tickets, ticketViews, users } from "../db/schema";
import type { SignedInMember } from "../env";
import { notFound } from "../lib/errors";
import { newId } from "../lib/ids";
import { isoTime } from "../lib/time";

/**
 * Notifications: the bell's list and how a new one reaches its agent. The rules
 * (which channels, "only when I'm Online", the sound) are shared/notification-preferences.ts,
 * the same code Settings and the mock use. Sending it on (email, the live event) is
 * hooks/realtime.ts → notifyAgent.
 */

/** The bell shows this many at most; older ones are still kept. */
const LIST_LIMIT = 200;

type NotificationRow = typeof notifications.$inferSelect;

function toNotification(row: NotificationRow): Notification {
  return { id: row.id, kind: row.kind, ticketId: row.ticketId, title: row.title, body: row.body, createdAt: row.createdAt, read: row.read };
}

/** The signed-in agent's notifications, newest first, leaving out those about tickets in Trash. */
export async function listNotifications(db: Db, member: SignedInMember): Promise<Notification[]> {
  const rows = await db
    .select({ notification: notifications })
    .from(notifications)
    .innerJoin(tickets, eq(tickets.id, notifications.ticketId))
    .where(and(eq(notifications.workspaceId, member.workspace.id), eq(notifications.agentId, member.agent.id), isNull(tickets.trashedAt)))
    .orderBy(desc(notifications.createdAt))
    .limit(LIST_LIMIT);
  return rows.map((row) => toNotification(row.notification));
}

/** Ids that aren't the agent's own are ignored, so nobody can mark another agent's notifications. */
export async function markNotificationsRead(db: Db, member: SignedInMember, notificationIds: Id[]): Promise<void> {
  if (notificationIds.length === 0) {
    return;
  }
  const statements: Statement[] = [];
  for (const chunk of chunkIds(notificationIds)) {
    statements.push(
      db
        .update(notifications)
        .set({ read: true })
        .where(and(eq(notifications.workspaceId, member.workspace.id), eq(notifications.agentId, member.agent.id), inArray(notifications.id, chunk))),
    );
  }
  await runTogether(db, statements);
}

/**
 * The agent has the ticket on screen: it is read, and so are their notifications about it,
 * and an email still waiting to tell them isn't needed. The dashboard says so only while
 * it can be seen, so loading a ticket never marks it.
 */
export async function markTicketRead(db: Db, member: SignedInMember, ticketId: Id, now: Date): Promise<void> {
  const workspaceId = member.workspace.id;
  const agentId = member.agent.id;
  const ticket = await db.query.tickets.findFirst({ columns: { id: true }, where: and(eq(tickets.workspaceId, workspaceId), eq(tickets.id, ticketId)) });
  if (!ticket) {
    throw notFound("ticket");
  }
  const viewedAt = isoTime(now);
  await runTogether(db, [
    db
      .update(tickets)
      .set({ unread: false })
      .where(and(eq(tickets.workspaceId, workspaceId), eq(tickets.id, ticketId))),
    db
      .update(notifications)
      .set({ read: true })
      .where(and(eq(notifications.workspaceId, workspaceId), eq(notifications.agentId, agentId), eq(notifications.ticketId, ticketId))),
    db
      .insert(ticketViews)
      .values({ workspaceId, ticketId, agentId, viewedAt })
      .onConflictDoUpdate({ target: [ticketViews.ticketId, ticketViews.agentId], set: { viewedAt } }),
  ]);
}

export async function markAllNotificationsRead(db: Db, member: SignedInMember): Promise<void> {
  await db
    .update(notifications)
    .set({ read: true })
    .where(and(eq(notifications.workspaceId, member.workspace.id), eq(notifications.agentId, member.agent.id), eq(notifications.read, false)));
}

// ---------- Delivering one ----------

export interface NotificationInput {
  agentId: Id;
  kind: NotificationKind;
  ticketId: Id;
  title: string;
  body: string;
}

/** Who a notification goes to, as far as delivering it needs to know. */
export interface Recipient {
  userId: Id;
  email: string;
  availability: AgentAvailability;
  preferences: AgentPreferences;
}

/** An active agent of the workspace who isn't in Trash; anyone else gets nothing. */
export async function findRecipient(db: Db, workspaceId: Id, agentId: Id): Promise<Recipient | null> {
  const rows = await db
    .select({ userId: users.id, email: users.email, availability: agents.availability, preferences: agents.preferences })
    .from(agents)
    .innerJoin(users, eq(users.id, agents.userId))
    .where(and(eq(agents.workspaceId, workspaceId), eq(agents.id, agentId), eq(agents.status, "active"), isNull(agents.trashedAt)))
    .limit(1);
  return rows[0] ?? null;
}

export interface Delivered {
  notification: Notification;
  /** How it reaches the agent in the dashboard right now. */
  delivery: NotificationDelivery;
  /** The channels the agent chose for this kind; email is sent from these. */
  channels: NotificationChannels;
}

/** Builds the notification and adds it to the bell's list when the agent wants it in the app, as the mock's deliverNotification does. */
export async function deliverNotification(db: Db, workspaceId: Id, recipient: Recipient, input: NotificationInput, now: Date): Promise<Delivered> {
  const notification: Notification = {
    id: newId("nt"),
    kind: input.kind,
    ticketId: input.ticketId,
    title: input.title,
    body: input.body,
    createdAt: isoTime(now),
    read: false,
  };
  const preferences = recipient.preferences.notifications;
  const delivery = deliveryFor(preferences, input.kind, recipient.availability);
  if (delivery.inApp) {
    await db.insert(notifications).values({ ...notification, workspaceId, agentId: input.agentId });
  }
  return { notification, delivery, channels: channelsFor(preferences, input.kind) };
}
