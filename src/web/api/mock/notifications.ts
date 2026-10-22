import type { Id, Notification, NotificationKind, Ticket } from "../../../shared/types";
import { newId, store } from "./store";

/** The signed-in agent's notifications. The API methods and the live simulation share these helpers. */

function byNewest(a: Notification, b: Notification): number {
  return b.createdAt.localeCompare(a.createdAt);
}

function isAboutTrashedTicket(notification: Notification): boolean {
  const ticket = store.tickets.find((candidate) => candidate.id === notification.ticketId);
  return ticket !== undefined && ticket.trashedAt !== null;
}

/** Newest first, leaving out notifications about tickets in Trash. */
export function notificationsNewestFirst(): Notification[] {
  const shown: Notification[] = [];
  for (const notification of store.notifications) {
    if (!isAboutTrashedTicket(notification)) {
      shown.push(notification);
    }
  }
  return shown.sort(byNewest);
}

/** Adds an unread notification about the ticket and returns it. */
export function addNotification(kind: NotificationKind, ticket: Ticket, title: string, body: string): Notification {
  const notification: Notification = {
    id: newId("nt"),
    kind,
    ticketId: ticket.id,
    title,
    body,
    createdAt: new Date().toISOString(),
    read: false,
  };
  store.notifications = [notification, ...store.notifications];
  return notification;
}

export function markRead(notificationIds: Id[]): void {
  for (const notification of store.notifications) {
    if (notificationIds.includes(notification.id)) {
      notification.read = true;
    }
  }
}

export function markAllRead(): void {
  for (const notification of store.notifications) {
    notification.read = true;
  }
}
