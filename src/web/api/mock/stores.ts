import { emptyStoreSnapshot, normalizeStoreUrl, storeNameOf } from "../../../shared/stores";
import type { FluentCartApproval, FluentCartSettings, FluentCartSettingsInput, Id, StoreConnectionTest, StorePurchases } from "../../../shared/types";
import { ApiError } from "../client";
import { demoStoreSnapshot } from "./store-fixtures";
import { notFound, store } from "./store";

/**
 * Stores in the mock: a customer's purchases from the example's FluentCart store
 * (store-fixtures.ts), and Settings → FluentCart. The mock keeps no password, only that
 * one was saved, and its store always answers.
 */

/** When each customer's purchases were last "read from the store", like the Worker's cache: Refresh reads them again. */
const fetchedAt = new Map<Id, string>();

export function getCustomerPurchases(customerId: Id, refresh: boolean): StorePurchases[] {
  const customer = store.customers.find((candidate) => candidate.id === customerId) ?? notFound("customer");
  if (!store.fluentCart.connected) {
    return [];
  }
  let readAt = fetchedAt.get(customerId);
  if (readAt === undefined || refresh) {
    readAt = new Date().toISOString();
    fetchedAt.set(customerId, readAt);
  }
  const snapshot = demoStoreSnapshot(customer.email) ?? emptyStoreSnapshot();
  const storeUrl = store.fluentCart.storeUrl;
  return [
    {
      connector: "fluentcart",
      storeName: storeNameOf(storeUrl),
      storeUrl,
      licenceActions: store.fluentCart.licenceActions,
      snapshot,
      fetchedAt: readAt,
      problem: null,
    },
  ];
}

export function saveFluentCartSettings(input: FluentCartSettingsInput): FluentCartSettings {
  const storeUrl = normalizeStoreUrl(input.storeUrl);
  if (storeUrl === null) {
    throw new ApiError("Enter your store's address, starting with https://.", 422);
  }
  const current = store.fluentCart;
  const sameStore = current.connected && current.storeUrl === storeUrl && current.username === input.username;
  if (!input.applicationPassword && !sameStore) {
    throw new ApiError("Enter the application password for this store and username.", 422);
  }
  const licenceActions = current.storeUrl === storeUrl && current.licenceActions;
  store.fluentCart = { connected: true, storeUrl, username: input.username, licenceActions };
  return store.fluentCart;
}

export function saveLicenceActions(allowed: boolean): FluentCartSettings {
  store.fluentCart = { ...store.fluentCart, licenceActions: allowed };
  return store.fluentCart;
}

/** The demo can't open a real store's approval screen, so it answers as for one that is offline. Entering a password works. */
export function startFluentCartApproval(value: string): FluentCartApproval {
  const storeUrl = normalizeStoreUrl(value);
  if (storeUrl === null) {
    throw new ApiError("Enter your store's address, starting with https://.", 422);
  }
  return { approvalUrl: null, problem: "unreachable" };
}

export function testFluentCartConnection(): StoreConnectionTest {
  if (!store.fluentCart.connected) {
    throw new ApiError("Connect FluentCart first: save the store's address, username and application password.", 409);
  }
  return { problem: null, licencesUnavailable: null };
}

export function disconnectFluentCart(): void {
  store.fluentCart = { connected: false, storeUrl: "", username: "", licenceActions: false };
  fetchedAt.clear();
}
