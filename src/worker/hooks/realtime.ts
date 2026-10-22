import type { Id, LiveEvent, NotificationKind } from "../../shared/types";
import type { Db } from "../db/client";

/**
 * Realtime, called by every other area. Owned by the realtime area, which
 * replaces these bodies; everyone else only calls them.
 */

/** Tells every open dashboard in the workspace that something changed. */
export async function publishLiveEvent(_env: Env, _workspaceId: Id, _event: LiveEvent): Promise<void> {
  // Filled in by the owning area.
}

export interface AgentNotification {
  agentId: Id;
  kind: NotificationKind;
  ticketId: Id;
  title: string;
  body: string;
}

/** Sends one notification to one agent, through the channels their notification preferences allow. */
export async function notifyAgent(_env: Env, _db: Db, _workspaceId: Id, _notification: AgentNotification): Promise<void> {
  // Filled in by the owning area.
}
