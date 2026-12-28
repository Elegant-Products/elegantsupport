import { and, asc, eq, isNull, lte, sql } from "drizzle-orm";
import { z } from "zod";
import type { AutoCloseSettings, Id } from "../../shared/types";
import { runTogether, type Db, type Statement } from "../db/client";
import { inOpenWorkspace } from "../db/open-workspaces";
import { tickets, workspaceSettings } from "../db/schema";
import { publishLiveEvent } from "../hooks/realtime";
import { RequestError } from "../lib/errors";
import { isoTime } from "../lib/time";
import { jobStatement, type JobHandler } from "../jobs/run-jobs";
import { AUTOMATION_AUTHOR_ID } from "../ai/author";
import { addEvent } from "./thread";
import type { TicketChanger } from "./ticket-effects";
import { changeTicket } from "./tickets";
import { readSettingsDocument, writeSettingsDocument } from "./workspace-settings";

/**
 * Auto-close: a ticket left in Pending, with nothing written on it for the set days,
 * closes by itself and its thread says "Closed automatically after 7 days in
 * Pending". The hourly cron finds each workspace's stale tickets (also the backlog
 * right after the setting is turned on) and queues one job per ticket, at most
 * AUTO_CLOSE_TICKETS_PER_SWEEP a workspace each hour, so no single run holds a whole
 * backlog. The job closes through changeTicket, so closing has its usual
 * consequences (the rating email, webhooks), but, as in the mock, it starts no rules.
 */

export const AUTO_CLOSE_JOB = "autoClose.close";

const DAY_MS = 24 * 60 * 60_000;
const MAX_DAYS = 365;
const DEFAULT_AUTO_CLOSE: AutoCloseSettings = { enabled: false, days: 7 };
/** Tickets one workspace queues for closing per hourly sweep; a bigger backlog closes over the next hours. */
const AUTO_CLOSE_TICKETS_PER_SWEEP = 100;

const autoClosePayload = z.object({ ticketId: z.string() });

export async function getAutoClose(db: Db, workspaceId: Id): Promise<AutoCloseSettings> {
  const saved = await readSettingsDocument<AutoCloseSettings>(db, workspaceId, "autoClose");
  return saved ?? DEFAULT_AUTO_CLOSE;
}

/** Saves the fields given; the rest stay as saved now. Tickets already past the limit close on the next hourly sweep, not inside this request. */
export async function saveAutoClose(db: Db, workspaceId: Id, changes: Partial<AutoCloseSettings>, now: Date): Promise<AutoCloseSettings> {
  const settings: AutoCloseSettings = { ...(await getAutoClose(db, workspaceId)), ...changes };
  const wholeDays = Number.isInteger(settings.days) && settings.days >= 1 && settings.days <= MAX_DAYS;
  if (!wholeDays) {
    throw new RequestError(422, `Auto-close needs a whole number of days from 1 to ${MAX_DAYS}.`);
  }
  const saved: AutoCloseSettings = { enabled: settings.enabled, days: settings.days };
  await writeSettingsDocument(db, workspaceId, "autoClose", saved, now);
  return saved;
}

/** Pending, out of Trash, not merged, not snoozed (a snooze is a promise to bring it back), and nobody has written since the cutoff. */
function isStalePending(cutoff: string) {
  return and(
    eq(tickets.status, "pending"),
    isNull(tickets.trashedAt),
    isNull(tickets.mergedIntoTicketId),
    isNull(tickets.snoozedUntil),
    lte(tickets.lastMessageAt, cutoff),
  );
}

function cutoffFor(days: number, now: Date): string {
  return isoTime(new Date(now.getTime() - days * DAY_MS));
}

/** Queues a closing job for each of the workspace's stale Pending tickets, up to AUTO_CLOSE_TICKETS_PER_SWEEP. */
async function queueStaleTickets(db: Db, workspaceId: Id, days: number, now: Date): Promise<void> {
  const stale = await db
    .select({ id: tickets.id })
    .from(tickets)
    .where(and(eq(tickets.workspaceId, workspaceId), isStalePending(cutoffFor(days, now))))
    .orderBy(asc(tickets.lastMessageAt))
    .limit(AUTO_CLOSE_TICKETS_PER_SWEEP);
  const statements: Statement[] = [];
  for (const ticket of stale) {
    statements.push(jobStatement(db, workspaceId, AUTO_CLOSE_JOB, { ticketId: ticket.id }, now));
  }
  await runTogether(db, statements);
}

/** The hourly sweep: every open workspace that has auto-close on. One workspace failing is logged and doesn't stop the rest. */
export async function closeStalePendingTicketsEverywhere(db: Db, now: Date): Promise<void> {
  const rows = await db
    .select({ workspaceId: workspaceSettings.workspaceId, value: workspaceSettings.value })
    .from(workspaceSettings)
    .where(
      and(
        eq(workspaceSettings.kind, "autoClose"),
        sql`json_extract(${workspaceSettings.value}, '$.enabled') = 1`,
        inOpenWorkspace(workspaceSettings.workspaceId),
      ),
    );
  for (const row of rows) {
    const settings = row.value as AutoCloseSettings;
    try {
      await queueStaleTickets(db, row.workspaceId, settings.days, now);
    } catch (error) {
      console.error(`Elegant Support auto-close sweep failed for workspace ${row.workspaceId}`, error);
    }
  }
}

/**
 * Closes one ticket the sweep found, if it is still stale under the workspace's
 * current setting: a reply, a change of status or turning auto-close off since then
 * leaves it alone, and so does a second run of the same job.
 */
export const autoCloseJob: JobHandler = async (db, env, job) => {
  const { ticketId } = autoClosePayload.parse(job.payload);
  const workspaceId = job.workspaceId;
  const settings = await getAutoClose(db, workspaceId);
  if (!settings.enabled) {
    return;
  }
  const now = new Date();
  const [stillStale] = await db
    .select({ id: tickets.id })
    .from(tickets)
    .where(and(eq(tickets.workspaceId, workspaceId), eq(tickets.id, ticketId), isStalePending(cutoffFor(settings.days, now))));
  if (!stillStale) {
    return;
  }
  const autoClose: TicketChanger = { workspaceId, actor: { id: AUTOMATION_AUTHOR_ID, name: "" }, byRule: true };
  await changeTicket(env, db, autoClose, ticketId, { status: "closed" }, now);
  const event = addEvent(
    db,
    workspaceId,
    { ticketId, event: "autoClosed", authorId: AUTOMATION_AUTHOR_ID, authorName: "", detail: String(settings.days) },
    now,
  );
  await runTogether(db, event);
  await publishLiveEvent(env, workspaceId, { type: "ticket_changed", ticketId });
};
