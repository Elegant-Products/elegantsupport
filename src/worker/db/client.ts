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
