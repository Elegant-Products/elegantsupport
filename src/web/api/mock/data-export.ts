import { DATA_EXPORT_KEEP_DAYS, dataExportReadme } from "../../../shared/data-export";
import type { DataExport } from "../../../shared/types";
import { zipDirectory, zipEntry, type ZipEntryRecord } from "../../../shared/zip";
import { ApiError } from "../client";
import { currentAgent, newId, store } from "./store";
import { notTrashed } from "./trash";

/**
 * Export data in the mock. Starting one builds a small archive in the page, with the
 * Worker's layout and README.txt and the demo's own records, so Download gives a real
 * ZIP. Each list call moves a running export a third of the way on, so the progress
 * bar can be seen, until it is ready.
 */

const DAY_MS = 24 * 60 * 60 * 1000;
const STEPS_TO_FINISH = 3;

interface MockExport {
  dataExport: DataExport;
  /** A blob address in this page, for the download. */
  archiveUrl: string;
  archiveSize: number;
}

const mockExports: MockExport[] = [];

function asJson(value: unknown): string {
  return JSON.stringify(value, null, 2);
}

/** The demo's records, in the files and order the Worker writes (worker/domain/data-export-parts.ts). */
function archiveFiles(startedAt: string): Array<{ path: string; text: string }> {
  return [
    { path: "README.txt", text: dataExportReadme(store.workspace.name, startedAt) },
    { path: "workspace.json", text: asJson({ workspace: store.workspace, roles: notTrashed(store.roles), mailboxes: store.mailboxes }) },
    { path: "agents.json", text: asJson(notTrashed(store.agents)) },
    { path: "teams.json", text: asJson(notTrashed(store.teams)) },
    { path: "tags.json", text: asJson(notTrashed(store.tags)) },
    { path: "saved-replies.json", text: asJson(notTrashed(store.savedReplies)) },
    { path: "help-centre/categories.json", text: asJson(store.kbCategories) },
    { path: "help-centre/articles/0001.json", text: asJson(notTrashed(store.kbArticles)) },
    { path: "customers/0001.json", text: asJson(notTrashed(store.customers)) },
    { path: "conversations/0001.json", text: asJson(notTrashed(store.tickets)) },
  ];
}

async function buildArchive(startedAt: string): Promise<Blob> {
  const modifiedAt = new Date(startedAt);
  const parts: Uint8Array<ArrayBuffer>[] = [];
  const records: ZipEntryRecord[] = [];
  for (const file of archiveFiles(startedAt)) {
    const entry = await zipEntry(file.path, file.text, modifiedAt);
    parts.push(entry.bytes);
    records.push(entry.record);
  }
  parts.push(zipDirectory(records, modifiedAt));
  return new Blob(parts, { type: "application/zip" });
}

function isRunning(entry: MockExport): boolean {
  return entry.dataExport.status === "running";
}

/** A running export goes a step further; at the last step it is ready. */
function advance(entry: MockExport): void {
  const dataExport = entry.dataExport;
  const step = Math.max(1, Math.ceil(dataExport.conversationsTotal / STEPS_TO_FINISH));
  dataExport.conversationsDone = Math.min(dataExport.conversationsTotal, dataExport.conversationsDone + step);
  if (dataExport.conversationsDone < dataExport.conversationsTotal) {
    return;
  }
  const now = Date.now();
  dataExport.status = "completed";
  dataExport.finishedAt = new Date(now).toISOString();
  dataExport.expiresAt = new Date(now + DATA_EXPORT_KEEP_DAYS * DAY_MS).toISOString();
  dataExport.sizeBytes = entry.archiveSize;
}

export function listDataExports(): DataExport[] {
  const list: DataExport[] = [];
  for (const entry of mockExports) {
    if (isRunning(entry)) {
      advance(entry);
    }
    list.push(entry.dataExport);
  }
  return list.reverse();
}

/** Builds the archive first, so it is ready to download when the export finishes. */
export async function prepareDataExport(): Promise<{ startedAt: string; archive: Blob }> {
  const startedAt = new Date().toISOString();
  return { startedAt, archive: await buildArchive(startedAt) };
}

export function startDataExport(prepared: { startedAt: string; archive: Blob }): DataExport {
  if (mockExports.some(isRunning)) {
    throw new ApiError("An export is already running. Wait for it to finish, then start another.", 409);
  }
  const dataExport: DataExport = {
    id: newId("exp"),
    status: "running",
    startedByName: currentAgent().name,
    startedAt: prepared.startedAt,
    finishedAt: null,
    conversationsTotal: notTrashed(store.tickets).length,
    conversationsDone: 0,
    sizeBytes: null,
    expiresAt: null,
    error: null,
  };
  mockExports.push({ dataExport, archiveUrl: URL.createObjectURL(prepared.archive), archiveSize: prepared.archive.size });
  return dataExport;
}

/** Where the finished export's archive downloads from: its blob in this page. */
export function dataExportUrl(dataExport: DataExport): string {
  const entry = mockExports.find((candidate) => candidate.dataExport.id === dataExport.id);
  return entry?.archiveUrl ?? "";
}
