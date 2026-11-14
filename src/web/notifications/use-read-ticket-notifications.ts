import { useEffect, useRef } from "react";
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
 *
 * Each notification is sent once. When saving fails the bell puts it back as
 * unread, and asking again on that change would repeat the failing call for as
 * long as the ticket stays open; it is marked the next time the ticket is opened.
 */
export function useReadTicketNotifications(ticketId: Id | undefined) {
  const notifications = useNotifications();
  const { mutate: markRead } = useMarkNotificationsRead();
  const alreadySent = useRef(new Set<Id>());

  useEffect(() => {
    alreadySent.current = new Set<Id>();
  }, [ticketId]);

  useEffect(() => {
    if (!ticketId || !notifications.data) {
      return;
    }
    const idsToSend: Id[] = [];
    for (const id of unreadIdsForTicket(notifications.data, ticketId)) {
      if (!alreadySent.current.has(id)) {
        alreadySent.current.add(id);
        idsToSend.push(id);
      }
    }
    if (idsToSend.length > 0) {
      markRead(idsToSend);
    }
  }, [ticketId, notifications.data, markRead]);
}
