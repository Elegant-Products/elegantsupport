import { openDb, type Db } from "../../src/worker/db/client";

/**
 * A database handle that counts the queries it sends, the way D1 counts them against
 * its limit per Worker invocation: each statement run on its own is one, and a batch
 * is one however many statements it holds.
 */

export interface CountedDb {
  db: Db;
  queries(): number;
}

const RUNS_A_QUERY = new Set(["all", "run", "first", "raw"]);

export function countingDb(database: D1Database): CountedDb {
  let count = 0;

  function countStatement(statement: D1PreparedStatement): D1PreparedStatement {
    return new Proxy(statement, {
      get(target, property) {
        if (property === "bind") {
          return (...values: unknown[]) => countStatement(target.bind(...values));
        }
        const value = Reflect.get(target, property, target);
        if (typeof value !== "function") {
          return value;
        }
        if (typeof property === "string" && RUNS_A_QUERY.has(property)) {
          count += 1;
        }
        return value.bind(target);
      },
    });
  }

  const counted = new Proxy(database, {
    get(target, property) {
      if (property === "prepare") {
        return (query: string) => countStatement(target.prepare(query));
      }
      const value = Reflect.get(target, property, target);
      if (typeof value !== "function") {
        return value;
      }
      if (property === "batch") {
        count += 1;
      }
      return value.bind(target);
    },
  });
  return { db: openDb(counted), queries: () => count };
}
