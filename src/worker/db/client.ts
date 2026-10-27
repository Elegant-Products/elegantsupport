import type { BatchItem } from "drizzle-orm/batch";
import { drizzle, type DrizzleD1Database } from "drizzle-orm/d1";
import * as schema from "./schema";

/** The database handle every domain module takes: Drizzle's sqlite-core over D1. */
export type Db = DrizzleD1Database<typeof schema>;

/** One write in a group that must land together. */
export type Statement = BatchItem<"sqlite">;

export function openDb(database: D1Database): Db {
  return drizzle(database, { schema });
}

/**
 * Runs writes as one D1 batch: they all land, or none do. D1 offers Workers batches,
 * not transactions, so every change that touches more than one row goes through here.
 */
export async function runTogether(db: Db, statements: Statement[]): Promise<void> {
  const [first, ...rest] = statements;
  if (!first) {
    return;
  }
  await db.batch([first, ...rest]);
}

/**
 * D1 binds at most 100 parameters per query (developers.cloudflare.com/d1/platform/limits/).
 * A list of ids goes into `IN (…)` this many at a time, leaving room for the query's
 * other parameters, like its workspace id.
 */
export const IDS_PER_QUERY = 90;

/** Splits a list of ids into lists of at most IDS_PER_QUERY: one query, or one statement, each. */
export function chunkIds<Item>(ids: readonly Item[]): Item[][] {
  const chunks: Item[][] = [];
  for (let start = 0; start < ids.length; start += IDS_PER_QUERY) {
    chunks.push(ids.slice(start, start + IDS_PER_QUERY));
  }
  return chunks;
}

/**
 * Runs a select that takes a list of ids once per chunk (chunkIds) and returns every
 * chunk's rows together. Order across chunks isn't kept: sort afterwards when it matters.
 */
export async function selectByIds<Item, Row>(ids: readonly Item[], selectChunk: (chunk: Item[]) => Promise<Row[]>): Promise<Row[]> {
  const rows: Row[] = [];
  for (const chunk of chunkIds(ids)) {
    const chunkRows = await selectChunk(chunk);
    rows.push(...chunkRows);
  }
  return rows;
}
