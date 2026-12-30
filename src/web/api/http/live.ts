import type { Notification, PushDevice } from "../../../shared/types";
import type { ApiClient } from "../client";
import { reportTicketPresence, subscribeTicketPresence, subscribeToLiveEvents } from "./live-stream";
import { requestJson } from "./request";

/** Live updates, presence, notifications and push devices. */
export const liveApi: Pick<
  ApiClient,
  | "subscribeToLiveEvents"
  | "subscribeTicketPresence"
  | "reportTicketPresence"
  | "listNotifications"
  | "markNotificationsRead"
  | "markAllNotificationsRead"
  | "enterTicketWorkspace"
  | "getPushPublicKey"
  | "listPushDevices"
  | "registerPushDevice"
  | "removePushDevice"
  | "testPushDevice"
> = {
  subscribeToLiveEvents,
  subscribeTicketPresence,
  reportTicketPresence,
  listNotifications: () => requestJson<Notification[]>("GET", "/notifications"),
  markNotificationsRead: (notificationIds) => requestJson<void>("POST", "/notifications/read", { notificationIds }),
  markAllNotificationsRead: () => requestJson<void>("POST", "/notifications/read-all", {}),
  enterTicketWorkspace: (ticketId) => requestJson<void>("POST", "/me/enter-ticket-workspace", { ticketId }),
  getPushPublicKey: async () => (await requestJson<{ publicKey: string }>("GET", "/push/key")).publicKey,
  listPushDevices: () => requestJson<PushDevice[]>("GET", "/push/devices"),
  registerPushDevice: (input) => requestJson<PushDevice>("POST", "/push/devices", input),
  removePushDevice: (deviceId) => requestJson<void>("DELETE", `/push/devices/${deviceId}`),
  testPushDevice: (deviceId, message) => requestJson<void>("POST", `/push/devices/${deviceId}/test`, message),
};
