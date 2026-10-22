import type { AgentPreferences } from "./types";

/**
 * What a new agent starts with. The Worker gives them to everyone who joins a
 * workspace, and the mock's example agent starts with the same.
 */
export const DEFAULT_AGENT_PREFERENCES: AgentPreferences = {
  accent: "claret",
  scheme: "system",
  shortcuts: {},
  sidebarCollapsed: false,
  // New chats are answered live, so their email copy is off.
  notifications: { kinds: { chat_started: { inApp: true, email: false, desktop: false } }, sound: true, onlyWhenOnline: true },
};
