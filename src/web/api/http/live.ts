import type { ApiClient } from "../client";
import { notBuilt } from "./not-built";

/** Live updates, presence and notifications. */

/** Until realtime is built nothing arrives; there is nothing to stop. */
function noLiveUpdates(): () => void {
  return () => {};
}

export const liveApi: Pick<
  ApiClient,
  "subscribeToLiveEvents" | "subscribeTicketPresence" | "reportTicketPresence" | "listNotifications" | "markNotificationsRead" | "markAllNotificationsRead"
> = {
  subscribeToLiveEvents: noLiveUpdates,
  subscribeTicketPresence: noLiveUpdates,
  reportTicketPresence: () => notBuilt("reportTicketPresence"),
  listNotifications: () => notBuilt("listNotifications"),
  markNotificationsRead: () => notBuilt("markNotificationsRead"),
  markAllNotificationsRead: () => notBuilt("markAllNotificationsRead"),
};
