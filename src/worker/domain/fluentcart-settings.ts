import { normalizeStoreUrl } from "../../shared/stores";
import type { FluentCartApproval, FluentCartSettings, FluentCartSettingsInput, Id, StoreConnectionTest } from "../../shared/types";
import type { Db } from "../db/client";
import { RequestError } from "../lib/errors";
import { decryptSecret, encryptSecret } from "../lib/secret-box";
import { isAllowedWebhookUrl } from "../lib/webhook-urls";
import { findFluentCartApproval, fluentCartConnector, type FluentCartCredentials } from "../stores/fluentcart";
import { forgetStoreLookups } from "./store-lookups";
import { deleteSettingsDocument, readSettingsDocument, writeSettingsDocument } from "./workspace-settings";

/**
 * Settings → FluentCart: the store's address, the WordPress username and its
 * Application Password. The password is stored encrypted (lib/secret-box.ts), like the
 * AI teammate's key, and never comes back from the API: the settings only say that one
 * is saved. Not saved at all means not connected.
 */

/** What the workspace_settings row holds. */
interface StoredFluentCartSettings {
  storeUrl: string;
  username: string;
  encryptedApplicationPassword: string;
  /** Missing until someone first turns it on or off. */
  licenceActions?: boolean;
}

/** What the encrypted password is bound to, so it can't be moved to another workspace or field. */
function passwordContext(workspaceId: Id): string {
  return `${workspaceId}:fluentcart`;
}

async function readStored(db: Db, workspaceId: Id): Promise<StoredFluentCartSettings | null> {
  return readSettingsDocument<StoredFluentCartSettings>(db, workspaceId, "fluentCart");
}

function toSettings(stored: StoredFluentCartSettings | null): FluentCartSettings {
  if (!stored) {
    return { connected: false, storeUrl: "", username: "", licenceActions: false };
  }
  return { connected: true, storeUrl: stored.storeUrl, username: stored.username, licenceActions: stored.licenceActions === true };
}

export async function getFluentCartSettings(db: Db, workspaceId: Id): Promise<FluentCartSettings> {
  return toSettings(await readStored(db, workspaceId));
}

/** The saved credentials, decrypted, for the connector; null when FluentCart isn't connected. */
export async function readFluentCartCredentials(db: Db, encryptionKey: string, workspaceId: Id): Promise<FluentCartCredentials | null> {
  const stored = await readStored(db, workspaceId);
  if (!stored) {
    return null;
  }
  const applicationPassword = await decryptSecret(encryptionKey, stored.encryptedApplicationPassword, passwordContext(workspaceId));
  return { storeUrl: stored.storeUrl, username: stored.username, applicationPassword, licenceActions: stored.licenceActions === true };
}

/** A password belongs to one user on one site, so a new address or username needs a new one. */
async function passwordToStore(
  encryptionKey: string,
  workspaceId: Id,
  current: StoredFluentCartSettings | null,
  input: FluentCartSettingsInput,
): Promise<string> {
  if (input.applicationPassword) {
    return encryptSecret(encryptionKey, input.applicationPassword, passwordContext(workspaceId));
  }
  const sameStore = current !== null && current.storeUrl === input.storeUrl && current.username === input.username;
  if (!sameStore) {
    throw new RequestError(422, "Enter the application password for this store and username.");
  }
  return current.encryptedApplicationPassword;
}

/**
 * The address as it is saved. Like a webhook's, it must be https on a public host
 * (lib/webhook-urls.ts), since the server sends the password there.
 */
function storeUrlToSave(value: string): string {
  const storeUrl = normalizeStoreUrl(value);
  if (storeUrl === null || !isAllowedWebhookUrl(storeUrl)) {
    throw new RequestError(422, "Enter your store's address, starting with https://.");
  }
  return storeUrl;
}

/** Where the store's owner approves the connection in WordPress. The address follows the same rule as a saved one. */
export async function startFluentCartApproval(typedStoreUrl: string): Promise<FluentCartApproval> {
  return findFluentCartApproval(storeUrlToSave(typedStoreUrl));
}

/** Saves the connection. Lookups cached from another store are forgotten, and changing licences was only allowed in the store it was turned on for. */
export async function saveFluentCartSettings(
  db: Db,
  encryptionKey: string,
  workspaceId: Id,
  input: FluentCartSettingsInput,
  now: Date,
): Promise<FluentCartSettings> {
  const current = await readStored(db, workspaceId);
  const storeUrl = storeUrlToSave(input.storeUrl);
  const toSave: FluentCartSettingsInput = { storeUrl, username: input.username, applicationPassword: input.applicationPassword };
  const encryptedApplicationPassword = await passwordToStore(encryptionKey, workspaceId, current, toSave);
  const sameStore = current !== null && current.storeUrl === storeUrl;
  const licenceActions = sameStore && current.licenceActions === true;
  const stored: StoredFluentCartSettings = { storeUrl, username: input.username, encryptedApplicationPassword, licenceActions };
  await writeSettingsDocument(db, workspaceId, "fluentCart", stored, now);
  if (current !== null && !sameStore) {
    await forgetStoreLookups(db, workspaceId, "fluentcart");
  }
  return toSettings(stored);
}

/** Lets the team change licences in the store, or stops them. */
export async function saveLicenceActions(db: Db, workspaceId: Id, allowed: boolean, now: Date): Promise<FluentCartSettings> {
  const current = await readStored(db, workspaceId);
  if (!current) {
    throw new RequestError(409, "Connect FluentCart first.");
  }
  const stored: StoredFluentCartSettings = { ...current, licenceActions: allowed };
  await writeSettingsDocument(db, workspaceId, "fluentCart", stored, now);
  return toSettings(stored);
}

/** Disconnects: the credentials and every lookup cached from the store go. */
export async function deleteFluentCartSettings(db: Db, workspaceId: Id): Promise<void> {
  await deleteSettingsDocument(db, workspaceId, "fluentCart");
  await forgetStoreLookups(db, workspaceId, "fluentcart");
}

/** Test connection, with the saved credentials. */
export async function testFluentCartConnection(db: Db, encryptionKey: string, workspaceId: Id): Promise<StoreConnectionTest> {
  const credentials = await readFluentCartCredentials(db, encryptionKey, workspaceId);
  if (!credentials) {
    throw new RequestError(409, "Connect FluentCart first: save the store's address, username and application password.");
  }
  return fluentCartConnector(credentials).testConnection();
}
