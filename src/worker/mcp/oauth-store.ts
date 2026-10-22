import { and, asc, eq, gt, isNull, lte, or, sql, type SQL } from "drizzle-orm";
import type { Db } from "../db/client";
import { oauthRecords } from "../db/schema";

/**
 * Where the MCP sign-in keeps its OAuth records. @cloudflare/workers-oauth-provider
 * stores everything (apps, consent pages in progress, grants, hashed tokens) through
 * Cloudflare KV's own API, on a binding it reads as `env.OAUTH_KV`. This answers the part
 * of that API it calls (get, put with an expiry and metadata, delete, list by prefix)
 * from D1's oauth_records table, so a self-hosted install still has one database and no
 * KV namespace to create. It is KV's public API, not the library's internals, so a newer
 * library version keeps working as long as it sticks to those four calls.
 *
 * D1 is also read-your-writes everywhere, where KV can take up to a minute to show a
 * change at other locations: a revoked grant stops at once.
 */

/** KV's maximum, which the library asks for when it pages through grants. */
const MAX_LIST_LIMIT = 1000;

interface PutOptions {
  /** Unix seconds. */
  expiration?: number;
  /** Seconds from now. */
  expirationTtl?: number;
  metadata?: unknown;
}

interface ListOptions {
  prefix?: string;
  limit?: number;
  cursor?: string;
}

interface ListedKey {
  name: string;
  expiration?: number;
  metadata?: unknown;
}

function nowInSeconds(): number {
  return Math.floor(Date.now() / 1000);
}

function expiresAtFor(options: PutOptions): number | null {
  if (options.expiration !== undefined) {
    return options.expiration;
  }
  if (options.expirationTtl !== undefined) {
    return nowInSeconds() + options.expirationTtl;
  }
  return null;
}

/** A record that hasn't expired yet. Expired ones stay hidden until the hourly sweep deletes them. */
function stillValid(): SQL | undefined {
  return or(isNull(oauthRecords.expiresAt), gt(oauthRecords.expiresAt, nowInSeconds()));
}

function startsWith(prefix: string): SQL {
  return sql`substr(${oauthRecords.key}, 1, ${prefix.length}) = ${prefix}`;
}

function toListedKey(row: typeof oauthRecords.$inferSelect): ListedKey {
  const key: ListedKey = { name: row.key };
  if (row.expiresAt !== null) {
    key.expiration = row.expiresAt;
  }
  if (row.metadata !== null) {
    key.metadata = JSON.parse(row.metadata);
  }
  return key;
}

async function get(db: Db, key: string, options?: { type?: "text" | "json" }): Promise<unknown> {
  const [row] = await db
    .select({ value: oauthRecords.value })
    .from(oauthRecords)
    .where(and(eq(oauthRecords.key, key), stillValid()));
  if (!row) {
    return null;
  }
  if (options?.type === "json") {
    return JSON.parse(row.value);
  }
  return row.value;
}

async function put(db: Db, key: string, value: string, options: PutOptions = {}): Promise<void> {
  let metadata: string | null = null;
  if (options.metadata !== undefined) {
    metadata = JSON.stringify(options.metadata);
  }
  const record = { key, value, metadata, expiresAt: expiresAtFor(options) };
  await db
    .insert(oauthRecords)
    .values(record)
    .onConflictDoUpdate({ target: oauthRecords.key, set: { value: record.value, metadata: record.metadata, expiresAt: record.expiresAt } });
}

async function remove(db: Db, key: string): Promise<void> {
  await db.delete(oauthRecords).where(eq(oauthRecords.key, key));
}

/** Keys in order, a page at a time. The cursor is the last key of the page before. */
async function list(db: Db, options: ListOptions = {}) {
  const limit = Math.min(options.limit ?? MAX_LIST_LIMIT, MAX_LIST_LIMIT);
  let afterCursor: SQL | undefined;
  if (options.cursor) {
    afterCursor = gt(oauthRecords.key, options.cursor);
  }
  let withPrefix: SQL | undefined;
  if (options.prefix) {
    withPrefix = startsWith(options.prefix);
  }
  // One more than asked for says whether another page follows.
  const rows = await db
    .select()
    .from(oauthRecords)
    .where(and(withPrefix, afterCursor, stillValid()))
    .orderBy(asc(oauthRecords.key))
    .limit(limit + 1);
  const page = rows.slice(0, limit);
  const keys: ListedKey[] = [];
  for (const row of page) {
    keys.push(toListedKey(row));
  }
  const complete = rows.length <= limit;
  if (complete) {
    return { keys, list_complete: true, cacheStatus: null };
  }
  return { keys, list_complete: false, cursor: page[page.length - 1].key, cacheStatus: null };
}

/** The store, as the binding the library reads. */
export function oauthStore(db: Db): KVNamespace {
  const store = {
    get: (key: string, options?: { type?: "text" | "json" }) => get(db, key, options),
    put: (key: string, value: string, options?: PutOptions) => put(db, key, value, options),
    delete: (key: string) => remove(db, key),
    list: (options?: ListOptions) => list(db, options),
  };
  // It answers only the calls above, which are the ones the library makes.
  return store as unknown as KVNamespace;
}

/** The hourly sweep: deletes the records whose time is up. */
export async function deleteExpiredOAuthRecords(db: Db): Promise<void> {
  await db.delete(oauthRecords).where(lte(oauthRecords.expiresAt, nowInSeconds()));
}
