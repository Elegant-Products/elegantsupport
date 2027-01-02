import { and, eq, inArray, lt, lte, type SQL } from "drizzle-orm";
import type { SQLiteColumn, SQLiteTable } from "drizzle-orm/sqlite-core";
import type { Db } from "../db/client";
import {
  emailChanges,
  jobs,
  notifications,
  outbox,
  passwordResets,
  ratingRequests,
  sessions,
  signInFailures,
  storeLookups,
  widgetChatSessions,
  widgetSites,
  widgetVisitors,
} from "../db/schema";
import { isoTime } from "../lib/time";

/**
 * The daily pruning sweep: rows that have done their job and would otherwise pile up
 * for ever. Tokens and sessions go once they have expired; records kept for a look go
 * after the retention periods below. Each table is deleted from in bounded rounds, and
 * one table failing is logged and doesn't stop the others.
 */

const DAY_MS = 24 * 60 * 60_000;

/** Wrong passwords are counted over 15 minutes (auth/sign-in-limit.ts); a day's are kept to look into an attack. */
const SIGN_IN_FAILURE_RETENTION_DAYS = 1;
/**
 * Done jobs. A queued account email names its link's row instead of carrying the token
 * (domain/account-emails.ts), so a done job holds nothing that opens an account.
 */
const DONE_JOB_RETENTION_DAYS = 7;
/** Dead jobs are kept longer, for a look at their last error. */
const DEAD_JOB_RETENTION_DAYS = 30;
/** Mail kept in the outbox instead of sent (no Postmark token set, so local development). */
const OUTBOX_RETENTION_DAYS = 7;
/** Notifications the agent has read; unread ones stay. */
const READ_NOTIFICATION_RETENTION_DAYS = 90;
/** A store's answer is used for ten minutes (domain/stores.ts); a day's are kept to show while a store can't be reached. */
const STORE_LOOKUP_RETENTION_DAYS = 1;
/** A website the widget hasn't loaded on for this long no longer has it. */
const WIDGET_SITE_RETENTION_DAYS = 90;

/** Rows one delete removes, and how many deletes one table gets per sweep: up to 10,000 rows a table a day. */
const ROWS_PER_DELETE = 1000;
const DELETES_PER_TABLE = 10;

interface PruneRule {
  name: string;
  table: SQLiteTable;
  /** The table's primary key. */
  key: SQLiteColumn;
  /** The rows to delete. */
  condition: SQL | undefined;
}

function daysBefore(now: Date, days: number): string {
  return isoTime(new Date(now.getTime() - days * DAY_MS));
}

/** Jobs with this status whose last try was due before the cutoff: run_at is when the job last ran. */
function finishedJobsBefore(status: "done" | "dead", cutoff: string): SQL | undefined {
  return and(eq(jobs.status, status), lt(jobs.runAt, cutoff));
}

function pruneRules(now: Date): PruneRule[] {
  const nowText = isoTime(now);
  return [
    { name: "expired sessions", table: sessions, key: sessions.id, condition: lte(sessions.expiresAt, nowText) },
    {
      name: "old sign-in failures",
      table: signInFailures,
      key: signInFailures.id,
      condition: lt(signInFailures.createdAt, daysBefore(now, SIGN_IN_FAILURE_RETENTION_DAYS)),
    },
    { name: "expired password resets", table: passwordResets, key: passwordResets.id, condition: lte(passwordResets.expiresAt, nowText) },
    { name: "expired email changes", table: emailChanges, key: emailChanges.id, condition: lte(emailChanges.expiresAt, nowText) },
    { name: "widget visitors gone a year", table: widgetVisitors, key: widgetVisitors.id, condition: lte(widgetVisitors.expiresAt, nowText) },
    {
      name: "expired widget chat sessions",
      table: widgetChatSessions,
      key: widgetChatSessions.tokenHash,
      condition: lte(widgetChatSessions.expiresAt, nowText),
    },
    {
      name: "websites without the widget any more",
      table: widgetSites,
      key: widgetSites.id,
      condition: lt(widgetSites.lastSeenAt, daysBefore(now, WIDGET_SITE_RETENTION_DAYS)),
    },
    { name: "expired rating links", table: ratingRequests, key: ratingRequests.id, condition: lte(ratingRequests.expiresAt, nowText) },
    { name: "done jobs", table: jobs, key: jobs.id, condition: finishedJobsBefore("done", daysBefore(now, DONE_JOB_RETENTION_DAYS)) },
    { name: "dead jobs", table: jobs, key: jobs.id, condition: finishedJobsBefore("dead", daysBefore(now, DEAD_JOB_RETENTION_DAYS)) },
    { name: "old outbox mail", table: outbox, key: outbox.id, condition: lt(outbox.createdAt, daysBefore(now, OUTBOX_RETENTION_DAYS)) },
    {
      name: "old read notifications",
      table: notifications,
      key: notifications.id,
      condition: and(eq(notifications.read, true), lt(notifications.createdAt, daysBefore(now, READ_NOTIFICATION_RETENTION_DAYS))),
    },
    {
      name: "old store lookups",
      table: storeLookups,
      key: storeLookups.id,
      condition: lt(storeLookups.fetchedAt, daysBefore(now, STORE_LOOKUP_RETENTION_DAYS)),
    },
  ];
}

/** Deletes the rule's rows ROWS_PER_DELETE at a time, until none are left or the table has had its DELETES_PER_TABLE. */
async function prune(db: Db, rule: PruneRule): Promise<void> {
  for (let round = 0; round < DELETES_PER_TABLE; round++) {
    const batch = db.select({ key: rule.key }).from(rule.table).where(rule.condition).limit(ROWS_PER_DELETE);
    const result = await db.delete(rule.table).where(inArray(rule.key, batch));
    if (result.meta.changes < ROWS_PER_DELETE) {
      return;
    }
  }
}

export async function pruneOldRows(db: Db, now: Date): Promise<void> {
  for (const rule of pruneRules(now)) {
    try {
      await prune(db, rule);
    } catch (error) {
      console.error(`Elegant Support pruning failed for ${rule.name}`, error);
    }
  }
}
