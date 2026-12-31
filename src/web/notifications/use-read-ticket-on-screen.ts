import { useEffect, useRef } from "react";
import type { Notification, Ticket } from "../../shared/types";
import { useMarkTicketRead, useNotifications } from "../api/queries";
import { useIsOnScreen } from "../lib/use-is-on-screen";

function newestUnreadId(notifications: Notification[], ticketId: string): string {
  for (const notification of notifications) {
    if (notification.ticketId === ticketId && !notification.read) {
      return notification.id;
    }
  }
  return "";
}

/**
 * Marks the open ticket and its notifications read, however it was opened, and again for
 * everything new that arrives on it. Only while the dashboard can be seen: a ticket left
 * open in a hidden tab stays unread, so its alert still goes out by email.
 *
 * What is on screen is sent once. When saving fails the bell shows it as unread again, and
 * asking again on that change would repeat the failing call for as long as the ticket
 * stays open; it is marked with the next message, or the next time the ticket is opened.
 */
export function useReadTicketOnScreen(ticket: Ticket | undefined): void {
  const notifications = useNotifications();
  const { mutate: markRead } = useMarkTicketRead();
  const isOnScreen = useIsOnScreen();
  const lastSent = useRef("");

  const ticketId = ticket?.id;
  const threadLength = ticket?.messages.length ?? 0;
  const unreadId = newestUnreadId(notifications.data ?? [], ticketId ?? "");

  useEffect(() => {
    if (!ticketId || !isOnScreen) {
      return;
    }
    const whatIsShown = `${ticketId}:${threadLength}:${unreadId}`;
    if (whatIsShown === lastSent.current) {
      return;
    }
    lastSent.current = whatIsShown;
    markRead(ticketId);
  }, [ticketId, threadLength, unreadId, isOnScreen, markRead]);
}
