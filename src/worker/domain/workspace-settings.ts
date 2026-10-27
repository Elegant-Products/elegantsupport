import { and, eq } from "drizzle-orm";
import type { Id } from "../../shared/types";
import type { Db } from "../db/client";
import { workspaceSettings } from "../db/schema";
import { isoTime } from "../lib/time";

/**
 * A workspace's settings documents: one JSON row per kind in workspace_settings.
 * Each kind's own domain module owns its shape and its defaults; these three
 * functions only read, write and delete the row. A missing row means the defaults.
 */

export type SettingsKind = "helpCentre" | "widget" | "ai" | "satisfaction" | "businessHours" | "autoClose" | "fluentCart";

/** The stored document, or null when the workspace has never saved this kind. */
export async function readSettingsDocument<Document>(db: Db, workspaceId: Id, kind: SettingsKind): Promise<Document | null> {
  const row = await db.query.workspaceSettings.findFirst({
    where: and(eq(workspaceSettings.workspaceId, workspaceId), eq(workspaceSettings.kind, kind)),
  });
  if (!row) {
    return null;
  }
  return row.value as Document;
}

/** Replaces the stored document, or creates it. */
export async function writeSettingsDocument<Document>(db: Db, workspaceId: Id, kind: SettingsKind, value: Document, now: Date): Promise<void> {
  const updatedAt = isoTime(now);
  await db
    .insert(workspaceSettings)
    .values({ workspaceId, kind, value, updatedAt })
    .onConflictDoUpdate({ target: [workspaceSettings.workspaceId, workspaceSettings.kind], set: { value, updatedAt } });
}

/** Deletes the stored document, so the kind is back to its defaults. */
export async function deleteSettingsDocument(db: Db, workspaceId: Id, kind: SettingsKind): Promise<void> {
  await db.delete(workspaceSettings).where(and(eq(workspaceSettings.workspaceId, workspaceId), eq(workspaceSettings.kind, kind)));
}
