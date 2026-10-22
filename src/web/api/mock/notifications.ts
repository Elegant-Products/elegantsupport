import { deliveryFor } from "../../../shared/notification-preferences";
import type { Id, Notification, NotificationDelivery, NotificationKind, Ticket } from "../../../shared/types";
import { currentAgent, newId, store } from "./store";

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

/**
 * A new unread notification about the ticket, delivered the way the signed-in
 * agent's preferences say: it joins the bell's list only when they want it in
 * the app. The delivery says whether to show it on the desktop and play the sound too.
 */
export function deliverNotification(
  kind: NotificationKind,
  ticket: Ticket,
  title: string,
  body: string,
): { notification: Notification; delivery: NotificationDelivery } {
  const notification: Notification = {
    id: newId("nt"),
    kind,
    ticketId: ticket.id,
    title,
    body,
    createdAt: new Date().toISOString(),
    read: false,
  };
  const delivery = deliveryFor(store.preferences.notifications, kind, currentAgent().availability);
  if (delivery.inApp) {
    store.notifications = [notification, ...store.notifications];
  }
  return { notification, delivery };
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
