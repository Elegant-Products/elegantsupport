import { storeNameOf } from "../../shared/stores";
import type { Id, StorePurchases } from "../../shared/types";
import type { Db } from "../db/client";
import type { SignedInMember } from "../env";
import { isoTime } from "../lib/time";
import { StoreError, type StoreConnector } from "../stores/connector";
import { fluentCartConnector } from "../stores/fluentcart";
import { getCustomer } from "./customers";
import { readFluentCartCredentials } from "./fluentcart-settings";
import { readCachedLookup, saveCachedLookup } from "./store-lookups";

/**
 * A customer's purchases from every connected store, looked up live by their email.
 * A store's answer is kept for STORE_LOOKUP_FRESH_MINUTES (store_lookups), so opening
 * tickets doesn't call the store each time; `refresh` asks it again. When a store
 * can't be read, its last answer still shows (up to a day old) with the problem.
 * The ticket's card, the customer page and the MCP tool all read through here.
 */

export const STORE_LOOKUP_FRESH_MINUTES = 10;

const MINUTE_MS = 60_000;

/** Every store the workspace has connected. A new connector adds its line here. */
export async function connectedStores(db: Db, encryptionKey: string, workspaceId: Id): Promise<StoreConnector[]> {
  const stores: StoreConnector[] = [];
  const fluentCart = await readFluentCartCredentials(db, encryptionKey, workspaceId);
  if (fluentCart) {
    stores.push(fluentCartConnector(fluentCart));
  }
  return stores;
}

function isFresh(fetchedAt: string, now: Date): boolean {
  return now.getTime() - new Date(fetchedAt).getTime() < STORE_LOOKUP_FRESH_MINUTES * MINUTE_MS;
}

async function purchasesFrom(db: Db, workspaceId: Id, store: StoreConnector, email: string, refresh: boolean, now: Date): Promise<StorePurchases> {
  const base = { connector: store.id, storeName: storeNameOf(store.storeUrl), storeUrl: store.storeUrl, licenceActions: store.licenceActions !== null };
  const cached = await readCachedLookup(db, workspaceId, store.id, email);
  if (cached && !refresh && isFresh(cached.fetchedAt, now)) {
    return { ...base, snapshot: cached.snapshot, fetchedAt: cached.fetchedAt, problem: null };
  }
  try {
    const snapshot = await store.lookupCustomer(email);
    await saveCachedLookup(db, workspaceId, store.id, email, snapshot, now);
    return { ...base, snapshot, fetchedAt: isoTime(now), problem: null };
  } catch (error) {
    if (!(error instanceof StoreError)) {
      throw error;
    }
    if (cached) {
      return { ...base, snapshot: cached.snapshot, fetchedAt: cached.fetchedAt, problem: error.problem };
    }
    return { ...base, snapshot: null, fetchedAt: null, problem: error.problem };
  }
}

/** What every connected store knows about this email, one answer per store, read at the same time. Empty when none is connected. */
export async function purchasesForEmail(db: Db, encryptionKey: string, workspaceId: Id, email: string, refresh: boolean, now: Date): Promise<StorePurchases[]> {
  const lookups: Promise<StorePurchases>[] = [];
  for (const store of await connectedStores(db, encryptionKey, workspaceId)) {
    lookups.push(purchasesFrom(db, workspaceId, store, email.toLowerCase(), refresh, now));
  }
  return Promise.all(lookups);
}

/** The customer's purchases. A customer in another workspace is a 404. */
export async function listCustomerPurchases(
  db: Db,
  encryptionKey: string,
  member: SignedInMember,
  customerId: Id,
  refresh: boolean,
  now: Date,
): Promise<StorePurchases[]> {
  const customer = await getCustomer(db, member, customerId);
  return purchasesForEmail(db, encryptionKey, member.workspace.id, customer.email, refresh, now);
}
