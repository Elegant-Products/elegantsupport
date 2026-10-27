import { and, eq } from "drizzle-orm";
import type { Id, StoreConnectorId, StoreCustomerSnapshot } from "../../shared/types";
import type { Db } from "../db/client";
import { storeLookups } from "../db/schema";
import { newId } from "../lib/ids";
import { isoTime } from "../lib/time";

/**
 * The short cache of store lookups (store_lookups), one row per workspace, connector
 * and lower-case email. domain/stores.ts decides when a row is fresh enough to use;
 * the daily pruning sweep deletes rows a day old.
 */

export interface CachedLookup {
  snapshot: StoreCustomerSnapshot;
  fetchedAt: string;
}

export async function readCachedLookup(db: Db, workspaceId: Id, connector: StoreConnectorId, email: string): Promise<CachedLookup | null> {
  const row = await db.query.storeLookups.findFirst({
    where: and(eq(storeLookups.workspaceId, workspaceId), eq(storeLookups.connector, connector), eq(storeLookups.email, email.toLowerCase())),
  });
  if (!row) {
    return null;
  }
  return { snapshot: row.snapshot, fetchedAt: row.fetchedAt };
}

/** Replaces the email's row, or adds it. */
export async function saveCachedLookup(
  db: Db,
  workspaceId: Id,
  connector: StoreConnectorId,
  email: string,
  snapshot: StoreCustomerSnapshot,
  now: Date,
): Promise<void> {
  const fetchedAt = isoTime(now);
  await db
    .insert(storeLookups)
    .values({ id: newId("sl"), workspaceId, connector, email: email.toLowerCase(), snapshot, fetchedAt })
    .onConflictDoUpdate({ target: [storeLookups.workspaceId, storeLookups.connector, storeLookups.email], set: { snapshot, fetchedAt } });
}

/** Every row from one connector: when it is disconnected or pointed at another store. */
export async function forgetStoreLookups(db: Db, workspaceId: Id, connector: StoreConnectorId): Promise<void> {
  await db.delete(storeLookups).where(and(eq(storeLookups.workspaceId, workspaceId), eq(storeLookups.connector, connector)));
}
