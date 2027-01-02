import type { Agent } from "../../../shared/types";
import * as data from "./fixtures";
import type { MockStore } from "./store";
import { readUrlSwitch } from "./url-switch";

/**
 * ?seed=new starts the mock as a brand-new workspace instead of the busy
 * "Assistant for Basecamp" example, so the setup checklist and every screen's empty
 * state can be seen. ?seed= goes back to the example. The tab remembers the
 * choice like ?fail=; the page reloads when the address changes, so the
 * mock starts again with the chosen data.
 */
export function startsAsNewWorkspace(): boolean {
  return readUrlSwitch("seed", "es-mock-seed") === "new";
}

/** The signed-in agent as they are the day they create the workspace: no teams, no history. */
function freshOwner(store: MockStore): Agent[] {
  const fresh: Agent[] = [];
  for (const agent of store.agents) {
    if (agent.id === data.currentAgentId) {
      // The new owner hasn't added a job title yet.
      fresh.push({ ...agent, jobTitle: "", teamIds: [], stats: { avgFirstResponseMinutes: null, chatsHandled: 0 } });
    }
  }
  return fresh;
}

/**
 * Empties the example data down to what a workspace has the moment it is
 * created: its owner, the built-in roles, one knowledge base category and
 * default settings. No mailbox, widget site, teammates, articles or
 * conversations yet, so every setup step starts undone.
 */
export function emptyForNewWorkspace(store: MockStore): void {
  store.agents = freshOwner(store);
  store.teams = [];
  store.mailboxes = [];
  store.tags = [];
  store.tickets = [];
  store.customers = [];
  store.savedReplies = [];
  store.kbCategories = store.kbCategories.slice(0, 1);
  store.kbArticles = [];
  store.aiSettings = { ...store.aiSettings, enabled: false, keyHint: null };
  store.fluentCart = { connected: false, storeUrl: "", username: "", licenceActions: false };
  store.widgetSettings = { ...store.widgetSettings, allowedDomains: [] };
  store.widgetSites = [];
  store.apiKeys = [];
  store.mcpConnections = [];
  store.notifications = [];
  // The new owner hasn't added a signature yet.
  store.profile = { signature: "", pendingEmail: null, password: null };
  store.setupChecklistHiddenBy = [];
}
