import { useEffect } from "react";
import type { Id, Notification } from "../../shared/types";
import { useMarkNotificationsRead, useNotifications } from "../api/queries";

/** The ids of the unread notifications about one ticket. */
function unreadIdsForTicket(notifications: Notification[], ticketId: Id): Id[] {
  const ids: Id[] = [];
  for (const notification of notifications) {
    if (notification.ticketId === ticketId && !notification.read) {
      ids.push(notification.id);
    }
  }
  return ids;
}

/**
 * Marks every unread notification about the open ticket read, however the
 * ticket was opened: the inbox, search, the palette, a link or the bell.
 * The bell drops straight away. Nothing is sent when nothing is unread.
 */
export function useReadTicketNotifications(ticketId: Id | undefined) {
  const notifications = useNotifications();
  const { mutate: markRead } = useMarkNotificationsRead();

  useEffect(() => {
    if (!ticketId || !notifications.data) {
      return;
    }
    const unreadIds = unreadIdsForTicket(notifications.data, ticketId);
    if (unreadIds.length > 0) {
      markRead(unreadIds);
    }
  }, [ticketId, notifications.data, markRead]);
}
