import type { AgentAvailability, NotificationChannels, NotificationDelivery, NotificationKind, NotificationPreferences } from "./types";

/**
 * Which notifications reach an agent, and how. Settings shows the same
 * defaults the server delivers with, so a kind nobody has changed looks and
 * behaves the same on both sides.
 */

/**
 * Push starts on for the kinds someone is waiting on: a new chat and a customer's reply.
 * It only reaches devices the agent turned push on for, so nothing arrives until they do.
 */
const PUSH_BY_DEFAULT: NotificationKind[] = ["chat_started", "customer_message"];

/** The channels of a kind the agent hasn't changed: the bell and email, and push for the kinds above. */
export function defaultChannelsFor(kind: NotificationKind): NotificationChannels {
  return { inApp: true, email: true, push: PUSH_BY_DEFAULT.includes(kind) };
}

export function channelsFor(preferences: NotificationPreferences, kind: NotificationKind): NotificationChannels {
  return preferences.kinds[kind] ?? defaultChannelsFor(kind);
}

/**
 * How a new notification of this kind reaches the agent right now. Email
 * isn't part of it: the server sends that on its own. "Only when I'm Online"
 * holds back the sound and the push notification while the agent is Away;
 * the bell still gets it.
 */
export function deliveryFor(preferences: NotificationPreferences, kind: NotificationKind, availability: AgentAvailability): NotificationDelivery {
  const channels = channelsFor(preferences, kind);
  const canInterrupt = !preferences.onlyWhenOnline || availability === "online";
  const push = channels.push && canInterrupt;
  return { inApp: channels.inApp, push, sound: preferences.sound && canInterrupt && channels.inApp };
}
