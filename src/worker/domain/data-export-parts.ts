import { dataExportReadme } from "../../shared/data-export";
import type { Id, Workspace } from "../../shared/types";
import type { Db } from "../db/client";
import { getAiSettings } from "./ai-settings";
import { getAutoClose } from "./auto-close";
import { listAutomationRules } from "./automation-rules";
import { getBusinessHours } from "./business-hours";
import { customerPage } from "./customers";
import { readHelpCentreSettings } from "./help-centre-settings";
import { kbArticlePage, listKbCategories } from "./knowledge-base";
import { listMailboxes } from "./mailboxes";
import { getSatisfactionSettings } from "./satisfaction";
import { listSavedReplies } from "./saved-replies";
import { listAgents } from "./agents";
import { listTags } from "./tags";
import { listTeams } from "./teams";
import { ticketPage } from "./ticket-records";
import { listWebhookEndpoints } from "./webhooks";
import { readWidgetSettings } from "./widget-settings";
import { listRoles } from "./workspace";

/**
 * What goes in a data export's archive, file by file, in the order the archive holds
 * them. Every record is the contract type the REST API returns for it, read through the
 * same domain functions, so the archive and the API never describe a record two ways.
 * Records in Trash are left out, as the dashboard's lists leave them out. README.txt
 * (shared/data-export.ts) describes the files to whoever opens the archive.
 */

export interface PartContext {
  env: Env;
  db: Db;
  workspace: Workspace;
  /** When the export started: README.txt's date, and every file's time in the archive. */
  startedAt: string;
  now: Date;
}

/** A part of the workspace that fits in one file. */
export interface OneFilePart {
  kind: "oneFile";
  path: string;
  /** The file's text. */
  write(context: PartContext): Promise<string>;
}

/** One record of a part in numbered files, with where it is in the part's order. */
export interface PositionedRecord {
  position: number;
  record: unknown;
}

/**
 * A part that can grow without end, in numbered files of at most
 * DATA_EXPORT_RECORDS_PER_FILE records: conversations, customers, articles. It is read
 * a page at a time, in the order of each record's position.
 */
export interface NumberedFilesPart {
  kind: "numberedFiles";
  /** The files are <folder>/0001.json, <folder>/0002.json… */
  folder: string;
  /** Conversations are what the export's progress counts. */
  countsAsConversations: boolean;
  readPage(db: Db, workspaceId: Id, afterPosition: number, limit: number): Promise<PositionedRecord[]>;
}

export type ExportPart = OneFilePart | NumberedFilesPart;

/** Two spaces of indent, so the files read well in any text editor. */
function asJson(value: unknown): string {
  return JSON.stringify(value, null, 2);
}

/** The workspace and every setting that isn't a secret: the AI key and webhook secrets come as their last four characters, as the API shows them. */
async function workspaceFile(context: PartContext): Promise<string> {
  const { db, workspace, now } = context;
  return asJson({
    workspace,
    roles: await listRoles(db, workspace.id),
    mailboxes: await listMailboxes(db, workspace.id),
    helpCentre: await readHelpCentreSettings(db, workspace),
    widget: await readWidgetSettings(db, workspace.id, now),
    aiTeammate: await getAiSettings(context.env, db, workspace.id),
    satisfaction: await getSatisfactionSettings(db, workspace.id),
    businessHours: await getBusinessHours(db, workspace),
    autoClose: await getAutoClose(db, workspace.id),
    automationRules: await listAutomationRules(db, workspace.id),
    webhookEndpoints: await listWebhookEndpoints(db, workspace.id),
  });
}

async function conversationRecords(db: Db, workspaceId: Id, afterPosition: number, limit: number): Promise<PositionedRecord[]> {
  const records: PositionedRecord[] = [];
  for (const ticket of await ticketPage(db, workspaceId, afterPosition, limit)) {
    records.push({ position: ticket.number, record: ticket });
  }
  return records;
}

async function customerRecords(db: Db, workspaceId: Id, afterPosition: number, limit: number): Promise<PositionedRecord[]> {
  const records: PositionedRecord[] = [];
  for (const { position, customer } of await customerPage(db, workspaceId, afterPosition, limit)) {
    records.push({ position, record: customer });
  }
  return records;
}

async function articleRecords(db: Db, workspaceId: Id, afterPosition: number, limit: number): Promise<PositionedRecord[]> {
  const records: PositionedRecord[] = [];
  for (const { position, article } of await kbArticlePage(db, workspaceId, afterPosition, limit)) {
    records.push({ position, record: article });
  }
  return records;
}

/** The archive's parts, in order. A job remembers where it is by a part's place in this list, so add new parts at the end. */
export const EXPORT_PARTS: ExportPart[] = [
  {
    kind: "oneFile",
    path: "README.txt",
    write: async ({ workspace, startedAt }) => dataExportReadme(workspace.name, startedAt),
  },
  { kind: "oneFile", path: "workspace.json", write: workspaceFile },
  { kind: "oneFile", path: "agents.json", write: async ({ db, workspace, now }) => asJson(await listAgents(db, workspace.id, now)) },
  { kind: "oneFile", path: "teams.json", write: async ({ db, workspace }) => asJson(await listTeams(db, workspace.id)) },
  { kind: "oneFile", path: "tags.json", write: async ({ db, workspace }) => asJson(await listTags(db, workspace.id)) },
  { kind: "oneFile", path: "saved-replies.json", write: async ({ db, workspace }) => asJson(await listSavedReplies(db, workspace.id)) },
  { kind: "oneFile", path: "help-centre/categories.json", write: async ({ db, workspace }) => asJson(await listKbCategories(db, workspace.id)) },
  { kind: "numberedFiles", folder: "help-centre/articles", countsAsConversations: false, readPage: articleRecords },
  { kind: "numberedFiles", folder: "customers", countsAsConversations: false, readPage: customerRecords },
  { kind: "numberedFiles", folder: "conversations", countsAsConversations: true, readPage: conversationRecords },
];

/** Pretty JSON for a numbered file's records. */
export function recordsFile(records: unknown[]): string {
  return asJson(records);
}
