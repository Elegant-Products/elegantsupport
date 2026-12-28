import { and, eq, inArray } from "drizzle-orm";
import type { HelpCentreSettings, HelpCentreSettingsInput, Id, Workspace } from "../../shared/types";
import { selectByIds, type Db } from "../db/client";
import { kbCategories } from "../db/schema";
import { appOrigin } from "../lib/app-url";
import { notFound } from "../lib/errors";
import { getHelpCentreHosting } from "../extensions";
import { readSettingsDocument, writeSettingsDocument } from "./workspace-settings";

/**
 * Settings → Help centre. The document stores everything but the address,
 * which the install decides: the help centre is served at /help on the
 * address the dashboard runs on (a host's custom domain can move it).
 */

/**
 * Where customers reach the workspace's help centre, like https://support.example.com/help:
 * /help on APP_URL, unless a host decides otherwise with setHelpCentreHosting (extensions.ts).
 */
export async function helpCentreAddress(env: Env, db: Db, workspaceId: Id): Promise<string> {
  return getHelpCentreHosting().addressOf(db, workspaceId, appOrigin(env));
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

/** Saves the fields given, everything but the address; the rest stay as saved now. Repeated category ids are kept once. */
export async function saveHelpCentreSettings(
  db: Db,
  workspace: Workspace,
  changes: Partial<HelpCentreSettingsInput>,
  address: string,
  now: Date,
): Promise<HelpCentreSettings> {
  const input: HelpCentreSettingsInput = { ...(await readHelpCentreSettings(db, workspace)), ...changes };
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

/**
 * Writes the defaults down when the workspace never saved these settings. Until then every
 * category counts as public, so without this a category added next would be public at once.
 */
export async function keepPublicCategoriesAsTheyAre(db: Db, workspace: Workspace, now: Date): Promise<void> {
  const saved = await readSettingsDocument<HelpCentreSettingsInput>(db, workspace.id, "helpCentre");
  if (saved) {
    return;
  }
  await writeSettingsDocument(db, workspace.id, "helpCentre", await defaultSettings(db, workspace), now);
}

/** Takes a deleted category off the help centre's public list, so saving the settings never names a category that is gone. */
export async function forgetPublicCategory(db: Db, workspaceId: Id, categoryId: Id, now: Date): Promise<void> {
  const saved = await readSettingsDocument<HelpCentreSettingsInput>(db, workspaceId, "helpCentre");
  if (!saved || !saved.publicCategoryIds.includes(categoryId)) {
    return;
  }
  const publicCategoryIds: Id[] = [];
  for (const id of saved.publicCategoryIds) {
    if (id !== categoryId) {
      publicCategoryIds.push(id);
    }
  }
  await writeSettingsDocument(db, workspaceId, "helpCentre", { ...saved, publicCategoryIds }, now);
}
