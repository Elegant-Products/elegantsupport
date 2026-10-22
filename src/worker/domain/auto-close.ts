import { and, eq, isNull, lte, sql } from "drizzle-orm";
import type { AutoCloseSettings, Id } from "../../shared/types";
import { runTogether, type Db } from "../db/client";
import { tickets, workspaceSettings } from "../db/schema";
import { emitWebhookEvent } from "../hooks/automations";
import { publishLiveEvent } from "../hooks/realtime";
import { RequestError } from "../lib/errors";
import { isoTime } from "../lib/time";
import { addEvent } from "./thread";
import { conversationEventData } from "./webhook-payloads";
import { readSettings, writeSettings } from "./workspace-settings";

/**
 * Auto-close: a ticket left in Pending, with nothing written on it for the set days,
 * closes by itself and its thread says "Closed automatically after 7 days in
 * Pending". The hourly cron sweeps every workspace that has it on; saving the setting
 * sweeps that workspace straight away. Closing this way starts no rules and asks for
 * no rating, as in the mock.
 */

const DAY_MS = 24 * 60 * 60_000;
const MAX_DAYS = 365;
const DEFAULT_AUTO_CLOSE: AutoCloseSettings = { enabled: false, days: 7 };

export function getAutoClose(db: Db, workspaceId: Id): Promise<AutoCloseSettings> {
  return readSettings(db, workspaceId, "autoClose", DEFAULT_AUTO_CLOSE);
}

export async function saveAutoClose(env: Env, db: Db, workspaceId: Id, settings: AutoCloseSettings, now: Date): Promise<AutoCloseSettings> {
  const wholeDays = Number.isInteger(settings.days) && settings.days >= 1 && settings.days <= MAX_DAYS;
  if (!wholeDays) {
    throw new RequestError(422, `Auto-close needs a whole number of days from 1 to ${MAX_DAYS}.`);
  }
  const saved = await writeSettings(db, workspaceId, "autoClose", { enabled: settings.enabled, days: settings.days }, now);
  if (saved.enabled) {
    await closeStalePendingTickets(env, db, workspaceId, saved.days, now);
  }
  return saved;
}

async function closeTicket(env: Env, db: Db, workspaceId: Id, ticketId: Id, days: number, now: Date): Promise<void> {
  const close = db
    .update(tickets)
    .set({ status: "closed", snoozedUntil: null })
    .where(and(eq(tickets.workspaceId, workspaceId), eq(tickets.id, ticketId)));
  const event = addEvent(db, workspaceId, { ticketId, event: "autoClosed", authorId: "automation", authorName: "", detail: String(days) }, now);
  await runTogether(db, [close, ...event]);
  await publishLiveEvent(env, workspaceId, { type: "ticket_changed", ticketId });
  const data = await conversationEventData(db, workspaceId, ticketId, { change: { from: "pending", to: "closed" } });
  if (data) {
    await emitWebhookEvent(env, db, workspaceId, "conversation.status_changed", data);
  }
}

/** Closes the workspace's tickets that have waited in Pending for `days` days with nobody writing. Returns how many it closed. */
export async function closeStalePendingTickets(env: Env, db: Db, workspaceId: Id, days: number, now: Date): Promise<number> {
  const cutoff = isoTime(new Date(now.getTime() - days * DAY_MS));
  const stale = await db
    .select({ id: tickets.id })
    .from(tickets)
    .where(and(eq(tickets.workspaceId, workspaceId), eq(tickets.status, "pending"), isNull(tickets.trashedAt), lte(tickets.lastMessageAt, cutoff)));
  for (const ticket of stale) {
    await closeTicket(env, db, workspaceId, ticket.id, days, now);
  }
  return stale.length;
}

/** The hourly sweep: every workspace that has auto-close on. */
export async function closeStalePendingTicketsEverywhere(env: Env, db: Db, now: Date): Promise<void> {
  const rows = await db
    .select({ workspaceId: workspaceSettings.workspaceId, value: workspaceSettings.value })
    .from(workspaceSettings)
    .where(and(eq(workspaceSettings.kind, "autoClose"), sql`json_extract(${workspaceSettings.value}, '$.enabled') = 1`));
  for (const row of rows) {
    const settings = row.value as AutoCloseSettings;
    await closeStalePendingTickets(env, db, row.workspaceId, settings.days, now);
  }
}
