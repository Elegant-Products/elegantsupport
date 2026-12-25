import { and, eq, isNull, sql } from "drizzle-orm";
import type { Id } from "../../shared/types";
import type { Db } from "../db/client";
import { agents, roles } from "../db/schema";

/** The teammates who answer the website widget's chats, and whether any of them is online. */

/** Only roles that can work tickets answer chats. */
const canWorkTickets = sql`EXISTS (SELECT 1 FROM json_each(${roles.permissions}) WHERE json_each.value = 'workTickets')`;

export function answeringAgents(db: Db, workspaceId: Id) {
  return db
    .select({ id: agents.id, availability: agents.availability })
    .from(agents)
    .innerJoin(roles, and(eq(roles.workspaceId, agents.workspaceId), eq(roles.id, agents.roleId)))
    .where(and(eq(agents.workspaceId, workspaceId), eq(agents.status, "active"), isNull(agents.trashedAt), canWorkTickets));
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
