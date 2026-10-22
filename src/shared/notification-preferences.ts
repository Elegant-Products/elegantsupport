import type { AgentAvailability, NotificationChannels, NotificationDelivery, NotificationKind, NotificationPreferences } from "./types";

/**
 * Which notifications reach an agent, and how. Settings shows the same
 * defaults the server delivers with, so a kind nobody has changed looks and
 * behaves the same on both sides.
 */

/** The bell and email, not the desktop: that needs the browser's permission first, so the agent turns it on themselves. */
export const DEFAULT_NOTIFICATION_CHANNELS: NotificationChannels = { inApp: true, email: true, desktop: false };

export function channelsFor(preferences: NotificationPreferences, kind: NotificationKind): NotificationChannels {
  return preferences.kinds[kind] ?? DEFAULT_NOTIFICATION_CHANNELS;
}

/**
 * How a new notification of this kind reaches the agent right now. Email
 * isn't part of it: the server sends that on its own. "Only when I'm Online"
 * holds back the sound and the desktop notification while the agent is Away;
 * the bell still gets it.
 */
export function deliveryFor(preferences: NotificationPreferences, kind: NotificationKind, availability: AgentAvailability): NotificationDelivery {
  const channels = channelsFor(preferences, kind);
  const canInterrupt = !preferences.onlyWhenOnline || availability === "online";
  const desktop = channels.desktop && canInterrupt;
  const reachesAgent = channels.inApp || desktop;
  return { inApp: channels.inApp, desktop, sound: preferences.sound && canInterrupt && reachesAgent };
}
