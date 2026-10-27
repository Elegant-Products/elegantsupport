import type { StoreCustomerSnapshot } from "./types";

/**
 * Store connections: the rule for a store's address (Settings → FluentCart checks it
 * before saving and the Worker checks it again), and the snapshot for an email a store
 * doesn't know. Web and Worker share them.
 */

/**
 * The store's address as it is saved, or null when it isn't one: https only (the
 * password goes with every request), a real host name, no username or password in it,
 * no query or fragment. A path is kept, since WordPress can live in a folder
 * ("https://example.com/shop"); the trailing slash goes.
 */
export function normalizeStoreUrl(value: string): string | null {
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || !url.hostname.includes(".")) {
    return null;
  }
  if (url.username !== "" || url.password !== "" || url.search !== "" || url.hash !== "") {
    return null;
  }
  let path = url.pathname;
  while (path.endsWith("/")) {
    path = path.slice(0, -1);
  }
  return `${url.origin}${path}`;
}

/** "https://shop.example.com/store" → "shop.example.com": how the dashboard names a store. */
export function storeNameOf(storeUrl: string): string {
  return new URL(storeUrl).hostname;
}

/** What a store answers for an email it has no customer for. */
export function emptyStoreSnapshot(): StoreCustomerSnapshot {
  return {
    found: false,
    lifetimeValue: 0,
    purchaseCount: 0,
    currency: null,
    licences: [],
    licencesUnavailable: null,
    subscriptions: [],
    orders: [],
  };
}
