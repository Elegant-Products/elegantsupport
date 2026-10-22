import type { Notification } from "../../../shared/types";
import type { ApiClient } from "../client";
import { reportTicketPresence, subscribeTicketPresence, subscribeToLiveEvents } from "./live-stream";
import { requestJson } from "./request";

/** Live updates, presence and notifications. */
export const liveApi: Pick<
  ApiClient,
  "subscribeToLiveEvents" | "subscribeTicketPresence" | "reportTicketPresence" | "listNotifications" | "markNotificationsRead" | "markAllNotificationsRead"
> = {
  subscribeToLiveEvents,
  subscribeTicketPresence,
  reportTicketPresence,
  listNotifications: () => requestJson<Notification[]>("GET", "/notifications"),
  markNotificationsRead: (notificationIds) => requestJson<void>("POST", "/notifications/read", { notificationIds }),
  markAllNotificationsRead: () => requestJson<void>("POST", "/notifications/read-all", {}),
};
