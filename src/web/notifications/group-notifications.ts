import type { Id, Notification } from "../../shared/types";

/** Every notification about one ticket, shown as one entry. */
export interface NotificationGroup {
  ticketId: Id;
  /** The newest notification: the entry shows its title, body and date. */
  newest: Notification;
  /** The rest, newest first. The "N updates" pill shows them. */
  older: Notification[];
  /** The ids of the group's unread notifications. Empty when it is all read. */
  unreadIds: Id[];
}

function byNewest(a: Notification, b: Notification): number {
  return b.createdAt.localeCompare(a.createdAt);
}

/** Groups notifications by the ticket they are about. Groups come newest first, by their newest notification. */
export function groupNotifications(notifications: Notification[]): NotificationGroup[] {
  const sorted = [...notifications].sort(byNewest);
  const groups: NotificationGroup[] = [];
  const groupByTicket = new Map<Id, NotificationGroup>();

  for (const notification of sorted) {
    let group = groupByTicket.get(notification.ticketId);
    if (group) {
      group.older.push(notification);
    } else {
      group = { ticketId: notification.ticketId, newest: notification, older: [], unreadIds: [] };
      groupByTicket.set(notification.ticketId, group);
      groups.push(group);
    }
    if (!notification.read) {
      group.unreadIds.push(notification.id);
    }
  }

  return groups;
}

/** How many groups have something unread: the number on the bell. */
export function countUnreadGroups(groups: NotificationGroup[]): number {
  let count = 0;
  for (const group of groups) {
    if (group.unreadIds.length > 0) {
      count += 1;
    }
  }
  return count;
}
