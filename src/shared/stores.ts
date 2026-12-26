import type { StoreConnectorId, StoreCustomerSnapshot, StoreLicence } from "./types";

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

/** "Lumen Forms Pro Business": the product with its plan. */
export function licenceName(licence: StoreLicence): string {
  if (licence.plan === null) {
    return licence.product;
  }
  return `${licence.product} ${licence.plan}`;
}

/** The records of a store that have a page of their own in its admin. */
export type StoreRecordKind = "customer" | "order" | "subscription" | "licence";

const FLUENTCART_PAGES: Record<StoreRecordKind, string> = {
  customer: "customers",
  order: "orders",
  subscription: "subscriptions",
  licence: "licenses",
};

/** A record's page in each store's admin. */
const RECORD_URLS: Record<StoreConnectorId, (adminUrl: string, kind: StoreRecordKind, id: string) => string> = {
  fluentcart: (adminUrl, kind, id) => `${adminUrl}/wp-admin/admin.php?page=fluent-cart#/${FLUENTCART_PAGES[kind]}/${encodeURIComponent(id)}/view`,
};

export function storeRecordUrl(connector: StoreConnectorId, adminUrl: string, kind: StoreRecordKind, id: string): string {
  return RECORD_URLS[connector](adminUrl, kind, id);
}

/** What a store answers for an email it has no customer for. */
export function emptyStoreSnapshot(): StoreCustomerSnapshot {
  return {
    found: false,
    customerId: "",
    adminUrl: "",
    lifetimeValue: 0,
    purchaseCount: 0,
    currency: null,
    licences: [],
    licencesUnavailable: null,
    subscriptions: [],
    orders: [],
  };
}
