import { normalizeStoreUrl } from "../../../shared/stores";
import type { FluentCartSettings, FluentCartSettingsInput, StoreConnectionTest } from "../../../shared/types";
import { ApiError } from "../client";
import { store } from "./store";

/**
 * Stores in the mock: Settings → FluentCart. The mock keeps no password, only that
 * one was saved, and its store always answers Test connection.
 */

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
  store.fluentCart = { connected: true, storeUrl, username: input.username };
  return store.fluentCart;
}

export function testFluentCartConnection(): StoreConnectionTest {
  if (!store.fluentCart.connected) {
    throw new ApiError("Connect FluentCart first: save the store's address, username and application password.", 409);
  }
  return { problem: null, licencesUnavailable: null };
}

export function disconnectFluentCart(): void {
  store.fluentCart = { connected: false, storeUrl: "", username: "" };
}
