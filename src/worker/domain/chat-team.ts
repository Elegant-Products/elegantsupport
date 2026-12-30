import { and, eq, isNull, sql } from "drizzle-orm";
import type { Id } from "../../shared/types";
import type { Db } from "../db/client";
import { agents, roles } from "../db/schema";
import { notifyAgent, type AgentNotification } from "../hooks/realtime";

/** The teammates who answer the website widget's chats: whether any of them is online, and telling them all about a chat nobody has taken. */

/** Only roles that can work tickets answer chats. */
const canWorkTickets = sql`EXISTS (SELECT 1 FROM json_each(${roles.permissions}) WHERE json_each.value = 'workTickets')`;

export function answeringAgents(db: Db, workspaceId: Id) {
  return db
    .select({ id: agents.id, availability: agents.availability })
    .from(agents)
    .innerJoin(roles, and(eq(roles.workspaceId, agents.workspaceId), eq(roles.id, agents.roleId)))
    .where(and(eq(agents.workspaceId, workspaceId), eq(agents.status, "active"), isNull(agents.trashedAt), canWorkTickets));
}

/** Notifies every teammate who answers chats, each through the channels they chose for this kind. */
export async function notifyAnsweringAgents(env: Env, db: Db, workspaceId: Id, notification: Omit<AgentNotification, "agentId">): Promise<void> {
  const sending: Promise<void>[] = [];
  for (const agent of await answeringAgents(db, workspaceId)) {
    sending.push(notifyAgent(env, db, workspaceId, { ...notification, agentId: agent.id }));
  }
  await Promise.all(sending);
}

/** Someone who answers chats is online now. The widget tells customers whether to expect a reply in minutes or by email. */
export async function someoneIsOnline(db: Db, workspaceId: Id): Promise<boolean> {
  for (const agent of await answeringAgents(db, workspaceId)) {
    if (agent.availability === "online") {
      return true;
    }
  }
  return false;
}
