import { eq, inArray } from "drizzle-orm";
import type { Id } from "../../shared/types";
import type { Db, Statement } from "../db/client";
import { agents, apiKeys, mcpConnections } from "../db/schema";
import { revokeAllGrants } from "../mcp/consent";

/**
 * What a password reset or change turns off besides sessions: the API keys a person made
 * and the apps they connected over MCP, in every workspace they're in. Both act as the
 * person and keep working without the password, so whoever learned the old password
 * could otherwise have made one to keep their way in.
 */

function agentIdsOf(db: Db, userId: Id) {
  return db.select({ id: agents.id }).from(agents).where(eq(agents.userId, userId));
}

/** Deletes the person's API keys and MCP connections. Batch them with the password change. */
export function deleteAppAccessStatements(db: Db, userId: Id): Statement[] {
  return [db.delete(apiKeys).where(inArray(apiKeys.agentId, agentIdsOf(db, userId))), db.delete(mcpConnections).where(eq(mcpConnections.userId, userId))];
}

/**
 * After the rows are gone (which already refuses the apps), revokes the OAuth grants
 * behind them, so the apps can't refresh their tokens either. Grants are stored under the
 * person's id, and older ones under their agent id (mcp_connections.grant_owner_id).
 */
export async function revokeMcpGrants(env: Env, db: Db, userId: Id): Promise<void> {
  await revokeAllGrants(env, userId);
  const rows = await agentIdsOf(db, userId);
  for (const agent of rows) {
    await revokeAllGrants(env, agent.id);
  }
}
