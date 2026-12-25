import { sql, type SQL } from "drizzle-orm";
import type { SQLiteColumn } from "drizzle-orm/sqlite-core";

/**
 * A host can close a workspace (workspaces.closed_at) and keep its data for a while, so it can
 * still be restored: the cloud does when an Owner deletes one. A closed workspace must look
 * deleted from outside. So every query that finds a workspace from something that arrives with
 * a request, an email or a cron (a session, a key, an address, a link's token, a queued job)
 * adds this condition on its workspace_id. Nothing closes a workspace on a self-hosted install.
 *
 * The subquery's own columns are written by hand: db.query.<table>.findFirst renames every
 * column object in its where to the table it reads.
 */
export function inOpenWorkspace(workspaceId: SQLiteColumn): SQL {
  return sql`EXISTS (SELECT 1 FROM workspaces AS open_workspace WHERE open_workspace.id = ${workspaceId} AND open_workspace.closed_at IS NULL)`;
}
