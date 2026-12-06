import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { DATA_EXPORT_KEEP_DAYS, DATA_EXPORT_RECORDS_PER_FILE } from "../../shared/data-export";
import { MAX_ZIP_BYTES, MAX_ZIP_ENTRIES, zipDirectory, zipEntry, zipEntryLength, type ZipEntryRecord } from "../../shared/zip";
import type { Db } from "../db/client";
import { dataExports, type DataExportCursor } from "../db/schema";
import { enqueueJob, isLastAttempt, type JobHandler } from "../jobs/run-jobs";
import { dataExportArchiveKey, dataExportPieceKey, dataExportPiecesPrefix, dataExportStoragePrefix } from "../lib/storage-keys";
import { isoTime } from "../lib/time";
import { EXPORT_PARTS, recordsFile, type NumberedFilesPart, type PartContext } from "./data-export-parts";
import { deleteStoredFilesUnder } from "./files";
import { THREADS_PER_QUERY } from "./ticket-records";
import { getWorkspaceById } from "./workspace";

/**
 * The data export's job: the archive one file at a time (data-export-parts.ts), until
 * about 15 seconds have passed or FILES_PER_RUN files are written, then it queues itself
 * again for the next cron minute. Each file is made whole in memory, compressed into its
 * ZIP entry and put in R2 as a piece of the archive; the cursor and the list of files
 * are saved right after, so a retry starts from the next file and a file written twice
 * replaces itself. Once every part is written, the pieces are streamed one after the
 * other, with the ZIP's central directory at the end, into the archive's one R2 object,
 * and deleted. A run that fails is tried again by the jobs runner; on its last try the
 * export is marked failed and its files are deleted.
 *
 * What keeps a big workspace inside the Workers limits: a run reads at most
 * FILES_PER_RUN files of DATA_EXPORT_RECORDS_PER_FILE records, a page of PAGE_SIZE at a
 * time (a few hundred D1 queries), and holds one file at a time, at most
 * MAX_FILE_CHARACTERS of JSON. Putting the archive together streams R2 to R2, so it
 * holds no more than a piece at a time either.
 */

export const DATA_EXPORT_JOB = "dataExport.build";

const TIME_BUDGET_MS = 15_000;
const FILES_PER_RUN = 4;
/** Records read in one go; a page of conversations reads their threads together, under D1's bound parameters. */
const PAGE_SIZE = THREADS_PER_QUERY;
/** A numbered file ends early once its JSON passes this many characters, so long conversations can't fill the Worker's memory. */
const MAX_FILE_CHARACTERS = 8_000_000;
const DAY_MS = 24 * 60 * 60_000;

/** Why an export stopped when the reason is ours, not something the workspace can change. */
export const STOPPED_ON_OUR_SIDE = "The export stopped on an error on our side. Start it again.";
const TOO_LARGE = "The archive would be larger than 4 GB, more than one export can hold.";

const payloadSchema = z.object({ exportId: z.string() });

type DataExportRow = typeof dataExports.$inferSelect;

/** What a run has done so far, saved after each file. */
interface Progress {
  cursor: DataExportCursor;
  files: ZipEntryRecord[];
  conversationsDone: number;
}

/** A refusal no retry can fix: the export ends with this message. */
class ExportStopped extends Error {}

// ---------- Writing the files ----------

/** One file of the archive, ready to compress, and where the export carries on after it. */
interface NextFile {
  /** Null when a part in numbered files ended exactly on its last file: nothing more to write for it. */
  file: { path: string; text: string } | null;
  cursor: DataExportCursor;
  conversations: number;
}

function startOfPart(partIndex: number): DataExportCursor {
  return { partIndex, afterPosition: 0, fileNumber: 1 };
}

/** "conversations/0003.json" */
function numberedPath(folder: string, fileNumber: number): string {
  return `${folder}/${String(fileNumber).padStart(4, "0")}.json`;
}

/** The records of the part's next numbered file, a page at a time, until the file is full or the part has no more. */
async function collectRecords(context: PartContext, part: NumberedFilesPart, afterPosition: number) {
  const records: unknown[] = [];
  let lastPosition = afterPosition;
  let characters = 0;
  while (records.length < DATA_EXPORT_RECORDS_PER_FILE && characters < MAX_FILE_CHARACTERS) {
    const page = await part.readPage(context.db, context.workspace.id, lastPosition, PAGE_SIZE);
    for (const item of page) {
      records.push(item.record);
      lastPosition = item.position;
      characters += JSON.stringify(item.record).length;
    }
    if (page.length < PAGE_SIZE) {
      return { records, lastPosition, partFinished: true };
    }
  }
  return { records, lastPosition, partFinished: false };
}

async function nextNumberedFile(context: PartContext, part: NumberedFilesPart, cursor: DataExportCursor): Promise<NextFile> {
  const { records, lastPosition, partFinished } = await collectRecords(context, part, cursor.afterPosition);
  let conversations = 0;
  if (part.countsAsConversations) {
    conversations = records.length;
  }

  let next: DataExportCursor = { partIndex: cursor.partIndex, afterPosition: lastPosition, fileNumber: cursor.fileNumber + 1 };
  if (partFinished) {
    next = startOfPart(cursor.partIndex + 1);
  }
  // An empty part still gets its first file, "[]", so every folder README.txt names is there.
  if (records.length === 0 && cursor.fileNumber > 1) {
    return { file: null, cursor: next, conversations };
  }
  return { file: { path: numberedPath(part.folder, cursor.fileNumber), text: recordsFile(records) }, cursor: next, conversations };
}

async function nextFile(context: PartContext, cursor: DataExportCursor): Promise<NextFile> {
  const part = EXPORT_PARTS[cursor.partIndex];
  if (part.kind === "oneFile") {
    const text = await part.write(context);
    return { file: { path: part.path, text }, cursor: startOfPart(cursor.partIndex + 1), conversations: 0 };
  }
  return nextNumberedFile(context, part, cursor);
}

/** Compresses the file into its ZIP entry and puts it in R2 as the archive's next piece. */
async function storePiece(env: Env, row: DataExportRow, index: number, path: string, text: string): Promise<ZipEntryRecord> {
  const entry = await zipEntry(path, text, new Date(row.startedAt));
  await env.FILES.put(dataExportPieceKey(row.workspaceId, row.id, index), entry.bytes);
  return entry.record;
}

async function saveProgress(db: Db, row: DataExportRow, progress: Progress): Promise<void> {
  await db
    .update(dataExports)
    .set({ cursor: progress.cursor, files: progress.files, conversationsDone: progress.conversationsDone })
    .where(eq(dataExports.id, row.id));
}

function isFinished(cursor: DataExportCursor): boolean {
  return cursor.partIndex >= EXPORT_PARTS.length;
}

/** Writes files until the run's time or file budget is spent, or every part is written. Returns where it got to. */
async function writeFiles(env: Env, db: Db, row: DataExportRow): Promise<Progress> {
  const context: PartContext = { env, db, workspace: await getWorkspaceById(db, row.workspaceId), startedAt: row.startedAt, now: new Date() };
  const progress: Progress = { cursor: row.cursor, files: row.files, conversationsDone: row.conversationsDone };
  const deadline = Date.now() + TIME_BUDGET_MS;
  let filesThisRun = 0;
  while (!isFinished(progress.cursor) && filesThisRun < FILES_PER_RUN && Date.now() < deadline) {
    const next = await nextFile(context, progress.cursor);
    if (next.file !== null) {
      const record = await storePiece(env, row, progress.files.length, next.file.path, next.file.text);
      progress.files = [...progress.files, record];
      filesThisRun += 1;
    }
    progress.cursor = next.cursor;
    progress.conversationsDone += next.conversations;
    await saveProgress(db, row, progress);
  }
  return progress;
}

// ---------- Putting the archive together ----------

function archiveLength(files: ZipEntryRecord[], directory: Uint8Array): number {
  let length = directory.byteLength;
  for (const file of files) {
    length += zipEntryLength(file);
  }
  return length;
}

/** Streams every piece, in order, then the central directory, into the archive's upload. */
async function writeArchive(env: Env, row: DataExportRow, files: ZipEntryRecord[], directory: Uint8Array, archive: WritableStream): Promise<void> {
  try {
    for (let index = 0; index < files.length; index += 1) {
      const piece = await env.FILES.get(dataExportPieceKey(row.workspaceId, row.id, index));
      if (!piece) {
        throw new Error(`Piece ${index} of data export ${row.id} is missing.`);
      }
      await piece.body.pipeTo(archive, { preventClose: true });
    }
    const writer = archive.getWriter();
    await writer.write(directory);
    await writer.close();
  } catch (error) {
    await archive.abort(error).catch(() => undefined);
    throw error;
  }
}

async function packArchive(env: Env, db: Db, row: DataExportRow, files: ZipEntryRecord[], now: Date): Promise<void> {
  const directory = zipDirectory(files, new Date(row.startedAt));
  const length = archiveLength(files, directory);
  if (length > MAX_ZIP_BYTES || files.length > MAX_ZIP_ENTRIES) {
    throw new ExportStopped(TOO_LARGE);
  }
  // R2 takes a stream of a known length in one upload, so the archive never sits in memory.
  const archive = new FixedLengthStream(length);
  const upload = env.FILES.put(dataExportArchiveKey(row.workspaceId, row.id), archive.readable, { httpMetadata: { contentType: "application/zip" } });
  await Promise.all([upload, writeArchive(env, row, files, directory, archive.writable)]);

  await db
    .update(dataExports)
    .set({
      status: "completed",
      files: [],
      sizeBytes: length,
      finishedAt: isoTime(now),
      expiresAt: isoTime(new Date(now.getTime() + DATA_EXPORT_KEEP_DAYS * DAY_MS)),
    })
    .where(eq(dataExports.id, row.id));
  await deleteStoredFilesUnder(env, dataExportPiecesPrefix(row.workspaceId, row.id));
}

// ---------- Ending ----------

/** Marks the export failed with `error` and deletes what it had written. Its record stays, with the error, for DATA_EXPORT_KEEP_DAYS. */
export async function failDataExport(env: Env, db: Db, row: DataExportRow, error: string, now: Date): Promise<void> {
  await db
    .update(dataExports)
    .set({ status: "failed", error, files: [], finishedAt: isoTime(now), expiresAt: isoTime(new Date(now.getTime() + DATA_EXPORT_KEEP_DAYS * DAY_MS)) })
    .where(eq(dataExports.id, row.id));
  await deleteStoredFilesUnder(env, dataExportStoragePrefix(row.workspaceId, row.id));
}

function failureMessage(error: unknown): string {
  if (error instanceof ExportStopped) {
    return error.message;
  }
  return STOPPED_ON_OUR_SIDE;
}

export const dataExportJob: JobHandler = async (db, env, job) => {
  const { exportId } = payloadSchema.parse(job.payload);
  const row = await db
    .select()
    .from(dataExports)
    .where(and(eq(dataExports.workspaceId, job.workspaceId), eq(dataExports.id, exportId)))
    .get();
  // Ran twice, or the export ended: nothing to do.
  if (!row || row.status !== "running") {
    return;
  }
  try {
    const progress = await writeFiles(env, db, row);
    if (isFinished(progress.cursor)) {
      await packArchive(env, db, row, progress.files, new Date());
      return;
    }
  } catch (error) {
    if (error instanceof ExportStopped || isLastAttempt(job)) {
      console.error("Elegant Support data export failed", error);
      await failDataExport(env, db, row, failureMessage(error), new Date());
      return;
    }
    throw error;
  }
  await enqueueJob(db, row.workspaceId, DATA_EXPORT_JOB, { exportId: row.id }, new Date());
};
