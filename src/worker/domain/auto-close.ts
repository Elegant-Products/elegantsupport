import { and, eq, isNull, lte, sql } from "drizzle-orm";
import type { AutoCloseSettings, Id } from "../../shared/types";
import { runTogether, type Db } from "../db/client";
import { tickets, workspaceSettings } from "../db/schema";
import { publishLiveEvent } from "../hooks/realtime";
import { RequestError } from "../lib/errors";
import { isoTime } from "../lib/time";
import { AUTOMATION_AUTHOR_ID } from "./automation-engine";
import { addEvent } from "./thread";
import type { TicketChanger } from "./ticket-effects";
import { changeTicket } from "./tickets";
import { readSettingsDocument, writeSettingsDocument } from "./workspace-settings";

/**
 * Auto-close: a ticket left in Pending, with nothing written on it for the set days,
 * closes by itself and its thread says "Closed automatically after 7 days in
 * Pending". The hourly cron sweeps every workspace that has it on; saving the setting
 * sweeps that workspace straight away. It closes through changeTicket, so closing has
 * its usual consequences (the rating email, webhooks), but, as in the mock, it starts
 * no rules.
 */

const DAY_MS = 24 * 60 * 60_000;
const MAX_DAYS = 365;
const DEFAULT_AUTO_CLOSE: AutoCloseSettings = { enabled: false, days: 7 };

export async function getAutoClose(db: Db, workspaceId: Id): Promise<AutoCloseSettings> {
  const saved = await readSettingsDocument<AutoCloseSettings>(db, workspaceId, "autoClose");
  return saved ?? DEFAULT_AUTO_CLOSE;
}

export async function saveAutoClose(env: Env, db: Db, workspaceId: Id, settings: AutoCloseSettings, now: Date): Promise<AutoCloseSettings> {
  const wholeDays = Number.isInteger(settings.days) && settings.days >= 1 && settings.days <= MAX_DAYS;
  if (!wholeDays) {
    throw new RequestError(422, `Auto-close needs a whole number of days from 1 to ${MAX_DAYS}.`);
  }
  const saved: AutoCloseSettings = { enabled: settings.enabled, days: settings.days };
  await writeSettingsDocument(db, workspaceId, "autoClose", saved, now);
  if (saved.enabled) {
    await closeStalePendingTickets(env, db, workspaceId, saved.days, now);
  }
  return saved;
}

async function closeTicket(env: Env, db: Db, workspaceId: Id, ticketId: Id, days: number, now: Date): Promise<void> {
  const autoClose: TicketChanger = { workspaceId, actor: { id: AUTOMATION_AUTHOR_ID, name: "" }, byRule: true };
  await changeTicket(env, db, autoClose, ticketId, { status: "closed" }, now);
  const event = addEvent(db, workspaceId, { ticketId, event: "autoClosed", authorId: AUTOMATION_AUTHOR_ID, authorName: "", detail: String(days) }, now);
  await runTogether(db, event);
  await publishLiveEvent(env, workspaceId, { type: "ticket_changed", ticketId });
}

/** Closes the workspace's tickets that have waited in Pending for `days` days with nobody writing. Returns how many it closed. */
export async function closeStalePendingTickets(env: Env, db: Db, workspaceId: Id, days: number, now: Date): Promise<number> {
  const cutoff = isoTime(new Date(now.getTime() - days * DAY_MS));
  const stale = await db
    .select({ id: tickets.id })
    .from(tickets)
    .where(
      and(
        eq(tickets.workspaceId, workspaceId),
        eq(tickets.status, "pending"),
        isNull(tickets.trashedAt),
        isNull(tickets.mergedIntoTicketId),
        lte(tickets.lastMessageAt, cutoff),
      ),
    );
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
