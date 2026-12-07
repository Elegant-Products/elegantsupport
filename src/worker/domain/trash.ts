import { and, asc, eq, isNotNull, lte } from "drizzle-orm";
import { TRASH_RETENTION_DAYS } from "../../shared/trash";
import type { Id, Permission, RestoreAllResult } from "../../shared/types";
import { runTogether, type Db, type Statement } from "../db/client";
import type { agents, automationRules, customers, kbArticles, roles, savedReplies, tags, teams, tickets, webhookEndpoints } from "../db/schema";
import type { SignedInMember } from "../env";
import { forbidden, notFound, RequestError } from "../lib/errors";
import { isoTime } from "../lib/time";
import { deleteStoredFiles } from "./files";
import { hasPermission } from "./workspace";

/**
 * Trash, the same five calls for every kind of record. Each kind (trash-kinds.ts)
 * says which table holds it, who may trash it, and what follows it in and out of
 * Trash; moving, restoring, deleting and listing then work the same way for all.
 * Anything in Trash longer than TRASH_RETENTION_DAYS is deleted for good by the
 * purge (purgeExpiredTrash, run by the hourly cron in create-worker.ts).
 */

export type TrashableTable =
  | typeof tickets
  | typeof kbArticles
  | typeof savedReplies
  | typeof customers
  | typeof tags
  | typeof teams
  | typeof agents
  | typeof webhookEndpoints
  | typeof automationRules
  // The open app has no Trash kind for roles; a host's custom roles go to Trash (extensions.ts → registerTrashKind).
  | typeof roles;

export interface TrashKindRules<Item> {
  table: TrashableTable;
  /** Who may trash, restore, delete and list this kind. */
  permission: Permission;
  /** Every record of the kind in the workspace's Trash, as the API returns them. */
  listTrashed(db: Db, workspaceId: Id): Promise<Item[]>;
  /** Throws a RequestError when this record can't go to Trash. */
  checkCanTrash?(db: Db, member: SignedInMember, id: Id): Promise<void>;
  /** Changes that go with the record into Trash, for the links that follow it. */
  afterTrash?(db: Db, workspaceId: Id, id: Id): Statement[];
  /** Runs after the record comes back from Trash. */
  afterRestore?(db: Db, workspaceId: Id, id: Id, now: Date): Promise<void>;
  /** The keys of the record's files in the FILES bucket, removed along with it. */
  storedFiles?(db: Db, workspaceId: Id, id: Id): Promise<string[]>;
  /** Removes the record for good, with whatever still links to it. */
  deleteForever(db: Db, workspaceId: Id, id: Id): Statement[];
  /** Tells open dashboards the record changed, when there is a live event for it. */
  announce?(env: Env, workspaceId: Id, id: Id): Promise<void>;
}

const DAY_MS = 24 * 60 * 60_000;
/** Records one "Restore all" call brings back; the client calls again for the rest. */
const RESTORE_ALL_PER_CALL = 50;
/** Records one purge deletes for good, across every kind; the rest go in the next hour's. */
const PURGE_PER_RUN = 100;

function setTrashedAt(db: Db, table: TrashableTable, workspaceId: Id, id: Id, trashedAt: string | null): Statement {
  return db
    .update(table)
    .set({ trashedAt })
    .where(and(eq(table.workspaceId, workspaceId), eq(table.id, id)));
}

/** When the record went to Trash: null when it isn't there. A record of another workspace isn't found. */
async function trashedAtOf(db: Db, table: TrashableTable, workspaceId: Id, id: Id): Promise<string | null> {
  const [row] = await db
    .select({ trashedAt: table.trashedAt })
    .from(table)
    .where(and(eq(table.workspaceId, workspaceId), eq(table.id, id)));
  if (!row) {
    throw notFound("item");
  }
  return row.trashedAt;
}

export function checkTrashPermission(member: SignedInMember, rules: TrashKindRules<unknown>): void {
  if (!hasPermission(member, rules.permission)) {
    throw forbidden();
  }
}

export async function moveToTrash(env: Env, db: Db, member: SignedInMember, rules: TrashKindRules<unknown>, id: Id, now: Date): Promise<void> {
  checkTrashPermission(member, rules);
  const workspaceId = member.workspace.id;
  const trashedAt = await trashedAtOf(db, rules.table, workspaceId, id);
  if (trashedAt !== null) {
    return;
  }
  await rules.checkCanTrash?.(db, member, id);
  const statements = [setTrashedAt(db, rules.table, workspaceId, id, isoTime(now))];
  if (rules.afterTrash) {
    statements.push(...rules.afterTrash(db, workspaceId, id));
  }
  await runTogether(db, statements);
  await rules.announce?.(env, workspaceId, id);
}

async function restore(env: Env, db: Db, rules: TrashKindRules<unknown>, workspaceId: Id, id: Id, now: Date): Promise<void> {
  await runTogether(db, [setTrashedAt(db, rules.table, workspaceId, id, null)]);
  await rules.afterRestore?.(db, workspaceId, id, now);
  await rules.announce?.(env, workspaceId, id);
}

export async function restoreFromTrash(env: Env, db: Db, member: SignedInMember, rules: TrashKindRules<unknown>, id: Id, now: Date): Promise<void> {
  checkTrashPermission(member, rules);
  const workspaceId = member.workspace.id;
  const trashedAt = await trashedAtOf(db, rules.table, workspaceId, id);
  if (trashedAt === null) {
    return;
  }
  await restore(env, db, rules, workspaceId, id, now);
}

async function countTrashed(db: Db, table: TrashableTable, workspaceId: Id): Promise<number> {
  return db.$count(table, and(eq(table.workspaceId, workspaceId), isNotNull(table.trashedAt)));
}

/** Restores up to RESTORE_ALL_PER_CALL of the kind's records and says how many are still in Trash. */
export async function restoreAllFromTrash(env: Env, db: Db, member: SignedInMember, rules: TrashKindRules<unknown>, now: Date): Promise<RestoreAllResult> {
  checkTrashPermission(member, rules);
  const workspaceId = member.workspace.id;
  const batch = await db
    .select({ id: rules.table.id })
    .from(rules.table)
    .where(and(eq(rules.table.workspaceId, workspaceId), isNotNull(rules.table.trashedAt)))
    .limit(RESTORE_ALL_PER_CALL);
  for (const record of batch) {
    await restore(env, db, rules, workspaceId, record.id, now);
  }
  return { remaining: await countTrashed(db, rules.table, workspaceId) };
}

/**
 * Deletes the record's files, then the record. Only Trash calls this, for records
 * already in Trash. Files first, as deleteUnsentUploads does: if deleting them fails,
 * the rows that name them are still there to try again, instead of files nothing
 * points at any more.
 */
async function deleteRecord(env: Env, db: Db, rules: TrashKindRules<unknown>, workspaceId: Id, id: Id): Promise<void> {
  let fileKeys: string[] = [];
  if (rules.storedFiles) {
    fileKeys = await rules.storedFiles(db, workspaceId, id);
  }
  await deleteStoredFiles(env, fileKeys);
  await runTogether(db, rules.deleteForever(db, workspaceId, id));
  await rules.announce?.(env, workspaceId, id);
}

export async function deleteForever(env: Env, db: Db, member: SignedInMember, rules: TrashKindRules<unknown>, id: Id): Promise<void> {
  checkTrashPermission(member, rules);
  const workspaceId = member.workspace.id;
  const trashedAt = await trashedAtOf(db, rules.table, workspaceId, id);
  if (trashedAt === null) {
    throw new RequestError(409, "Only items in Trash can be deleted for good. Move it to Trash first.");
  }
  await deleteRecord(env, db, rules, workspaceId, id);
}

/** What every record in Trash has. */
export interface TrashedRecord {
  trashedAt: string | null;
}

function newestTrashedFirst(a: TrashedRecord, b: TrashedRecord): number {
  return (b.trashedAt ?? "").localeCompare(a.trashedAt ?? "");
}

/** Everything of one kind in the workspace's Trash, most recently trashed first. */
export async function listTrash(db: Db, member: SignedInMember, rules: TrashKindRules<TrashedRecord>): Promise<TrashedRecord[]> {
  checkTrashPermission(member, rules);
  const items = await rules.listTrashed(db, member.workspace.id);
  return items.sort(newestTrashedFirst);
}

/**
 * Deletes for good, in every workspace, what has been in Trash longer than the retention
 * period: the oldest first, at most PURGE_PER_RUN records a run (the rest wait an hour).
 * A record or kind that fails is logged and doesn't stop the others.
 */
export async function purgeExpiredTrash(env: Env, db: Db, kinds: TrashKindRules<TrashedRecord>[], now: Date): Promise<void> {
  const cutoff = isoTime(new Date(now.getTime() - TRASH_RETENTION_DAYS * DAY_MS));
  let budget = PURGE_PER_RUN;
  for (const rules of kinds) {
    if (budget === 0) {
      return;
    }
    try {
      const deleted = await purgeKind(env, db, rules, cutoff, budget);
      budget -= deleted;
    } catch (error) {
      console.error("Elegant Support Trash purge failed for one kind", error);
    }
  }
}

/** Deletes up to `limit` expired records of one kind. Returns how many it tried, failures included. */
async function purgeKind(env: Env, db: Db, rules: TrashKindRules<TrashedRecord>, cutoff: string, limit: number): Promise<number> {
  const expired = await db
    .select({ workspaceId: rules.table.workspaceId, id: rules.table.id })
    .from(rules.table)
    .where(lte(rules.table.trashedAt, cutoff))
    .orderBy(asc(rules.table.trashedAt))
    .limit(limit);
  for (const record of expired) {
    try {
      await deleteRecord(env, db, rules, record.workspaceId, record.id);
    } catch (error) {
      console.error(`Elegant Support Trash purge failed for ${record.id} in workspace ${record.workspaceId}`, error);
    }
  }
  return expired.length;
}
