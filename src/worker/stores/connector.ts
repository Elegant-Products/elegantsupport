import type { StoreConnectionTest, StoreConnectorId, StoreCustomerSnapshot, StoreLicence, StoreLicenceSite, StoreProblem } from "../../shared/types";

/**
 * A store Elegant Support can look a customer up in, live. FluentCart is the first
 * (fluentcart.ts); SureCart, Easy Digital Downloads and WooCommerce each add one file
 * like it, a settings module (domain/<store>-settings.ts) and a line in
 * connectedStores (domain/stores.ts). Nothing else changes: the cache, the API route,
 * the dashboard's card and the MCP tool only see this interface.
 */
export interface StoreConnector {
  id: StoreConnectorId;
  /** The store's address, as saved. */
  storeUrl: string;
  /** What the store knows about this email. Throws StoreError when the store can't be read. */
  lookupCustomer(email: string): Promise<StoreCustomerSnapshot>;
  /**
   * One licence, read now, with its key; null when the store has none with this id, or it
   * isn't the customer's with this email. Throws StoreError when the store can't be read.
   */
  readLicence(email: string, licenceId: string): Promise<StoreLicenceRecord | null>;
  /** Changing licences in the store; null when the workspace hasn't turned it on. */
  licenceActions: StoreLicenceActions | null;
  /** Whether the saved credentials can read everything lookupCustomer reads. Never throws StoreError: a problem is the answer. */
  testConnection(): Promise<StoreConnectionTest>;
}

/** A licence with what the snapshot leaves out. It stays on the server: the key is only sent to an agent who copies it. */
export interface StoreLicenceRecord {
  licence: StoreLicence;
  key: string;
  sites: StoreLicenceSite[];
}

/** The only requests that change anything in a store. Each throws StoreError when the store refuses or doesn't answer; without an answer, the change may still have happened. */
export interface StoreLicenceActions {
  removeSite(licenceId: string, siteId: string): Promise<void>;
  extend(licenceId: string, newExpiry: Date): Promise<void>;
  /** Makes a new key; the old one stops working. */
  replaceKey(licenceId: string): Promise<void>;
}

/** A store that couldn't be read, and why. Its message never holds the store's answer or the credentials. */
export class StoreError extends Error {
  constructor(readonly problem: StoreProblem) {
    super(`The store couldn't be read: ${problem}.`);
    this.name = "StoreError";
  }
}

/** How long one request to a store may take. A lookup makes up to five, four of them at once. */
export const STORE_REQUEST_TIMEOUT_MS = 8000;

/** Each list in a snapshot (orders, subscriptions, licences) holds at most this many, newest first. */
export const STORE_LIST_LIMIT = 10;
