import { and, count, desc, eq, inArray, isNull, lte, notExists, sql } from "drizzle-orm";
import { dataExportFileName } from "../../shared/data-export";
import type { DataExport, Id } from "../../shared/types";
import { runTogether, type Db } from "../db/client";
import { dataExports, jobs, tickets } from "../db/schema";
import type { SignedInMember } from "../env";
import { jobStatement } from "../jobs/run-jobs";
import { notFound, RequestError } from "../lib/errors";
import { newId } from "../lib/ids";
import { dataExportArchiveKey, dataExportStoragePrefix } from "../lib/storage-keys";
import { isoTime } from "../lib/time";
import { DATA_EXPORT_JOB, failDataExport, STOPPED_ON_OUR_SIDE } from "./data-export-job";
import { deleteStoredFilesUnder } from "./files";

/**
 * Settings → Export data: a ZIP of JSON files with everything the workspace holds, for
 * people who may export data (Owner and Admin). Starting one only queues the job that
 * writes it (data-export-job.ts), so no request runs long; the page polls the list for
 * progress, then downloads the archive from R2. The hourly sweep deletes an archive and
 * its record DATA_EXPORT_KEEP_DAYS after it finished, and ends an export whose job died.
 */

const HISTORY_LENGTH = 10;
/** Exports one hourly sweep deletes; more wait for the next. */
const EXPIRED_PER_SWEEP = 50;

type DataExportRow = typeof dataExports.$inferSelect;

export function toDataExport(row: DataExportRow): DataExport {
  return {
    id: row.id,
    status: row.status,
    startedByName: row.startedByName,
    startedAt: row.startedAt,
    finishedAt: row.finishedAt,
    conversationsTotal: row.conversationsTotal,
    conversationsDone: row.conversationsDone,
    sizeBytes: row.sizeBytes,
    expiresAt: row.expiresAt,
    error: row.error,
  };
}

/** The workspace's exports, newest first. Ones past their DATA_EXPORT_KEEP_DAYS wait for the sweep but are no longer listed. */
export async function listDataExports(db: Db, workspaceId: Id, now: Date): Promise<DataExport[]> {
  const rows = await db.select().from(dataExports).where(eq(dataExports.workspaceId, workspaceId)).orderBy(desc(dataExports.startedAt)).limit(HISTORY_LENGTH);
  const list: DataExport[] = [];
  for (const row of rows) {
    if (!isExpired(row, now)) {
      list.push(toDataExport(row));
    }
  }
  return list;
}

function isExpired(row: DataExportRow, now: Date): boolean {
  return row.expiresAt !== null && row.expiresAt <= isoTime(now);
}

async function countConversations(db: Db, workspaceId: Id): Promise<number> {
  const [row] = await db
    .select({ total: count() })
    .from(tickets)
    .where(and(eq(tickets.workspaceId, workspaceId), isNull(tickets.trashedAt)));
  return row.total;
}

/** Starts an export of the member's workspace. One runs at a time. The export and its job are written together, so it can't be left without one. */
export async function startDataExport(db: Db, member: SignedInMember, now: Date): Promise<DataExport> {
  const workspaceId = member.workspace.id;
  const running = await db
    .select({ id: dataExports.id })
    .from(dataExports)
    .where(and(eq(dataExports.workspaceId, workspaceId), eq(dataExports.status, "running")))
    .get();
  if (running) {
    throw alreadyRunning();
  }

  const row: DataExportRow = {
    id: newId("exp"),
    workspaceId,
    status: "running",
    cursor: { partIndex: 0, afterPosition: 0, fileNumber: 1 },
    files: [],
    conversationsTotal: await countConversations(db, workspaceId),
    conversationsDone: 0,
    sizeBytes: null,
    error: null,
    startedByName: member.agent.name,
    startedAt: isoTime(now),
    finishedAt: null,
    expiresAt: null,
  };
  try {
    await runTogether(db, [db.insert(dataExports).values(row), jobStatement(db, workspaceId, DATA_EXPORT_JOB, { exportId: row.id }, now)]);
  } catch (error) {
    // Another start won the race between the check above and this write (data_exports_one_running).
    if (isOneRunningViolation(error)) {
      throw alreadyRunning();
    }
    throw error;
  }
  return toDataExport(row);
}

function alreadyRunning(): RequestError {
  return new RequestError(409, "An export is already running. Wait for it to finish, then start another.");
}

function isOneRunningViolation(error: unknown): boolean {
  return error instanceof Error && error.message.includes("UNIQUE constraint failed: data_exports.workspace_id");
}

export interface DataExportArchive {
  body: ReadableStream;
  sizeBytes: number;
  fileName: string;
}

/** A finished export's archive, while it is kept. Any other export, or one of another workspace, is a 404. */
export async function readDataExportArchive(env: Env, db: Db, member: SignedInMember, exportId: Id, now: Date): Promise<DataExportArchive> {
  const workspaceId = member.workspace.id;
  const row = await db
    .select()
    .from(dataExports)
    .where(and(eq(dataExports.workspaceId, workspaceId), eq(dataExports.id, exportId)))
    .get();
  if (!row || row.status !== "completed" || isExpired(row, now)) {
    throw notFound("export");
  }
  const archive = await env.FILES.get(dataExportArchiveKey(workspaceId, row.id));
  if (!archive) {
    throw notFound("export");
  }
  return { body: archive.body, sizeBytes: archive.size, fileName: dataExportFileName(member.workspace.name, row.startedAt) };
}

// ---------- The hourly sweep ----------

/**
 * Exports still "running" whose job is gone: it died after its last try without the
 * export being told (a run that kept stopping part-way). Without this the page would
 * poll it for ever and no new export could start.
 */
async function stalledExports(db: Db): Promise<DataExportRow[]> {
  const liveJob = db
    .select({ id: jobs.id })
    .from(jobs)
    .where(
      and(
        eq(jobs.workspaceId, dataExports.workspaceId),
        eq(jobs.kind, DATA_EXPORT_JOB),
        inArray(jobs.status, ["pending", "running"]),
        sql`json_extract(${jobs.payload}, '$.exportId') = ${dataExports.id}`,
      ),
    );
  return db
    .select()
    .from(dataExports)
    .where(and(eq(dataExports.status, "running"), notExists(liveJob)));
}

/** Ends exports whose job died, and deletes exports, with their archive, once they are past DATA_EXPORT_KEEP_DAYS. */
export async function sweepDataExports(env: Env, db: Db, now: Date): Promise<void> {
  for (const row of await stalledExports(db)) {
    await failDataExport(env, db, row, STOPPED_ON_OUR_SIDE, now);
  }

  const expired = await db
    .select()
    .from(dataExports)
    .where(lte(dataExports.expiresAt, isoTime(now)))
    .limit(EXPIRED_PER_SWEEP);
  for (const row of expired) {
    // The files go first, then the row, so a sweep that stops half-way leaves the row to try again.
    await deleteStoredFilesUnder(env, dataExportStoragePrefix(row.workspaceId, row.id));
    await db.delete(dataExports).where(eq(dataExports.id, row.id));
  }
}
