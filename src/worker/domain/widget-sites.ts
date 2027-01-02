import { and, count, desc, eq, inArray, sql } from "drizzle-orm";
import type { Id, StoredWidgetSettings, WidgetSite } from "../../shared/types";
import { isAllowedHost, isWebsiteHostname } from "../../shared/widget";
import type { Db } from "../db/client";
import { inOpenWorkspace } from "../db/open-workspaces";
import { widgetSites, workspaceSettings } from "../db/schema";
import { newId } from "../lib/ids";
import { isoTime } from "../lib/time";
import { hostnameOf, selectWorkspaceByEmbedKey, type WidgetCaller } from "./widget-access";
import { readWidgetSettings } from "./widget-settings";

/**
 * The websites the widget has really loaded on. widget.js asks for its config on every page
 * that has the snippet, so that call tells us where it is installed, also on a website that
 * isn't allowed to show it. Anyone can copy an embed key, so a website seen here is only
 * ever offered to the workspace to allow; it is never allowed by itself.
 */

const DAY_MS = 24 * 60 * 60_000;
/** An embed key is public, so made-up websites can't fill the table. */
const MAX_SITES_PER_WORKSPACE = 50;

async function lastSeen(db: Db, workspaceId: Id, hostname: string): Promise<string | null> {
  const row = await db
    .select({ lastSeenAt: widgetSites.lastSeenAt })
    .from(widgetSites)
    .where(and(eq(widgetSites.workspaceId, workspaceId), eq(widgetSites.hostname, hostname)))
    .get();
  return row?.lastSeenAt ?? null;
}

async function hasRoomForSite(db: Db, workspaceId: Id): Promise<boolean> {
  const [row] = await db.select({ sites: count() }).from(widgetSites).where(eq(widgetSites.workspaceId, workspaceId));
  return row.sites < MAX_SITES_PER_WORKSPACE;
}

/** Notes that the widget loaded on the caller's website. The helpdesk's own pages and local test sites don't count. */
export async function recordWidgetSite(db: Db, caller: WidgetCaller, now: Date): Promise<void> {
  if (caller.origin === undefined || caller.origin === caller.appOrigin) {
    return;
  }
  const hostname = hostnameOf(caller.origin);
  if (hostname === null || !isWebsiteHostname(hostname)) {
    return;
  }
  const [widget] = await selectWorkspaceByEmbedKey(db, caller.embedKey);
  if (!widget) {
    return;
  }
  const seenAt = await lastSeen(db, widget.workspaceId, hostname);
  const seenToday = seenAt !== null && now.getTime() - new Date(seenAt).getTime() < DAY_MS;
  if (seenToday) {
    return;
  }
  if (seenAt === null && !(await hasRoomForSite(db, widget.workspaceId))) {
    return;
  }
  await db
    .insert(widgetSites)
    .values({ id: newId("wst"), workspaceId: widget.workspaceId, hostname, firstSeenAt: isoTime(now), lastSeenAt: isoTime(now) })
    .onConflictDoUpdate({ target: [widgetSites.workspaceId, widgetSites.hostname], set: { lastSeenAt: isoTime(now) } });
}

/** Every website the widget was seen on, the most recent first, and whether each one may show it. */
export async function listWidgetSites(db: Db, workspaceId: Id, now: Date): Promise<WidgetSite[]> {
  const settings = await readWidgetSettings(db, workspaceId, now);
  const rows = await db.select().from(widgetSites).where(eq(widgetSites.workspaceId, workspaceId)).orderBy(desc(widgetSites.lastSeenAt));
  const sites: WidgetSite[] = [];
  for (const row of rows) {
    sites.push({ hostname: row.hostname, lastSeenAt: row.lastSeenAt, allowed: isAllowedHost(row.hostname, settings.allowedDomains) });
  }
  return sites;
}

/** How far a workspace got with its widget. */
export interface WidgetProgress {
  allowedDomains: string[];
  /** A website that shows the widget to customers now: seen there, allowed, and the widget is on. */
  liveSite: string | null;
}

/**
 * The widget's progress in each of these workspaces. One that never opened its widget
 * settings isn't in the map. A deleted (closed) workspace isn't either.
 */
export async function widgetProgressOf(db: Db, workspaceIds: Id[]): Promise<Map<Id, WidgetProgress>> {
  const progress = new Map<Id, WidgetProgress>();
  if (workspaceIds.length === 0) {
    return progress;
  }
  // The ids travel as one JSON value, because D1 allows 100 parameters a query.
  const ids = sql`(SELECT value FROM json_each(${JSON.stringify(workspaceIds)}))`;
  const settingsRows = await db
    .select({ workspaceId: workspaceSettings.workspaceId, value: workspaceSettings.value })
    .from(workspaceSettings)
    .where(and(eq(workspaceSettings.kind, "widget"), inArray(workspaceSettings.workspaceId, ids), inOpenWorkspace(workspaceSettings.workspaceId)));
  const siteRows = await db.select().from(widgetSites).where(inArray(widgetSites.workspaceId, ids));

  for (const row of settingsRows) {
    const settings = row.value as Pick<StoredWidgetSettings, "enabled" | "allowedDomains">;
    let liveSite: string | null = null;
    for (const site of siteRows) {
      const isHere = site.workspaceId === row.workspaceId;
      if (isHere && settings.enabled && isAllowedHost(site.hostname, settings.allowedDomains)) {
        liveSite = site.hostname;
      }
    }
    progress.set(row.workspaceId, { allowedDomains: settings.allowedDomains, liveSite });
  }
  return progress;
}
