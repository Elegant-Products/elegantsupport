import { and, eq } from "drizzle-orm";
import type { Id } from "../../shared/types";
import type { Db } from "../db/client";
import { workspaceSettings } from "../db/schema";
import { isoTime } from "../lib/time";

/**
 * A workspace's settings documents: one JSON row per kind in workspace_settings.
 * Each kind's own domain module owns its shape and its defaults; a workspace that
 * never saved a kind gets that module's defaults.
 */

export type SettingsKind = "helpCentre" | "widget" | "ai" | "satisfaction" | "businessHours" | "autoClose";

export async function readSettings<Value>(db: Db, workspaceId: Id, kind: SettingsKind, defaults: Value): Promise<Value> {
  const row = await db.query.workspaceSettings.findFirst({
    where: and(eq(workspaceSettings.workspaceId, workspaceId), eq(workspaceSettings.kind, kind)),
  });
  if (!row) {
    return defaults;
  }
  return row.value as Value;
}

export async function writeSettings<Value>(db: Db, workspaceId: Id, kind: SettingsKind, value: Value, now: Date): Promise<Value> {
  const updatedAt = isoTime(now);
  await db
    .insert(workspaceSettings)
    .values({ workspaceId, kind, value, updatedAt })
    .onConflictDoUpdate({ target: [workspaceSettings.workspaceId, workspaceSettings.kind], set: { value, updatedAt } });
  return value;
}
