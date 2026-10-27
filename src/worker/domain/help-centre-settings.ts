import { and, eq, inArray } from "drizzle-orm";
import type { HelpCentreSettings, HelpCentreSettingsInput, Id, Workspace } from "../../shared/types";
import { selectByIds, type Db } from "../db/client";
import { kbCategories } from "../db/schema";
import { notFound } from "../lib/errors";
import { getHelpCentreHosting } from "../extensions";
import { readSettingsDocument, writeSettingsDocument } from "./workspace-settings";

/**
 * Settings → Help centre. The document stores everything but the address,
 * which the install decides: the help centre is served at /help on the
 * address the dashboard runs on (a host's custom domain can move it).
 */

/**
 * Where customers reach the workspace's help centre, like https://support.example.com/help.
 * `appUrl` is any address on the install (a request's, or APP_URL). A host decides it
 * with setHelpCentreHosting (extensions.ts).
 */
export async function helpCentreAddress(db: Db, workspaceId: Id, appUrl: string): Promise<string> {
  return getHelpCentreHosting().addressOf(db, workspaceId, new URL(appUrl).origin);
}

/** A workspace that never saved these settings: on, named after the workspace, every category public, with Contact us. */
async function defaultSettings(db: Db, workspace: Workspace): Promise<HelpCentreSettingsInput> {
  const categories = await db
    .select({ id: kbCategories.id })
    .from(kbCategories)
    .where(eq(kbCategories.workspaceId, workspace.id))
    .orderBy(kbCategories.position);
  const publicCategoryIds: Id[] = [];
  for (const category of categories) {
    publicCategoryIds.push(category.id);
  }
  return { enabled: true, title: workspace.name, intro: "", publicCategoryIds, contactUs: true };
}

/** The saved settings without the address, or the defaults. The public help centre reads these too. */
export async function readHelpCentreSettings(db: Db, workspace: Workspace): Promise<HelpCentreSettingsInput> {
  const saved = await readSettingsDocument<HelpCentreSettingsInput>(db, workspace.id, "helpCentre");
  if (saved) {
    return saved;
  }
  return defaultSettings(db, workspace);
}

export async function getHelpCentreSettings(db: Db, workspace: Workspace, address: string): Promise<HelpCentreSettings> {
  const settings = await readHelpCentreSettings(db, workspace);
  return { ...settings, url: address };
}

/** Only this workspace's own categories can be made public. */
async function checkCategories(db: Db, workspaceId: Id, categoryIds: Id[]): Promise<void> {
  if (categoryIds.length === 0) {
    return;
  }
  const found = await selectByIds(categoryIds, (chunk) =>
    db
      .select({ id: kbCategories.id })
      .from(kbCategories)
      .where(and(eq(kbCategories.workspaceId, workspaceId), inArray(kbCategories.id, chunk))),
  );
  if (found.length !== categoryIds.length) {
    throw notFound("category");
  }
}

/** Saves everything but the address. Repeated category ids are kept once. */
export async function saveHelpCentreSettings(
  db: Db,
  workspace: Workspace,
  input: HelpCentreSettingsInput,
  address: string,
  now: Date,
): Promise<HelpCentreSettings> {
  const publicCategoryIds = [...new Set(input.publicCategoryIds)];
  await checkCategories(db, workspace.id, publicCategoryIds);
  const settings: HelpCentreSettingsInput = {
    enabled: input.enabled,
    title: input.title,
    intro: input.intro,
    publicCategoryIds,
    contactUs: input.contactUs,
  };
  await writeSettingsDocument(db, workspace.id, "helpCentre", settings, now);
  return { ...settings, url: address };
}
