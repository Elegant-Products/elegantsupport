import { allowedDomainFor } from "../../shared/site-connection";
import { isAllowedHost } from "../../shared/widget";
import type { Id, StoredWidgetSettings, WidgetSettings, WidgetSettingsInput } from "../../shared/types";
import type { Db } from "../db/client";
import { newId } from "../lib/ids";
import { readSettingsDocument, writeSettingsDocument } from "./workspace-settings";

/**
 * Settings → Website widget. The embed key ties the install snippet to the
 * workspace, so it is made once, the first time the settings are read, and
 * never changes when the settings are saved. The widget's public endpoints
 * read the allowed sites from readWidgetSettings. The script's address isn't
 * stored: it is APP_URL's /widget.js, where this install serves the bundle.
 */

/** Where the install serves widget.js (built from src/web/widget/embed). */
export function widgetScriptUrl(appUrl: string): string {
  return new URL("/widget.js", appUrl).toString();
}

/** The settings as the dashboard shows them, with the script's address for the install snippet. */
export function withScriptUrl(settings: StoredWidgetSettings, appUrl: string): WidgetSettings {
  return { ...settings, scriptUrl: widgetScriptUrl(appUrl) };
}

/** A workspace that never saved these settings: on, no allowed sites yet, the contact form with an optional name. */
function defaultSettings(): StoredWidgetSettings {
  return {
    enabled: true,
    embedKey: newId("wk"),
    allowedDomains: [],
    layout: "tabs",
    position: "right",
    launcherLabel: "",
    welcomeMessage: "",
    articleSuggestions: true,
    aiAnswers: false,
    nameField: "optional",
    subjectField: "hidden",
    attachments: true,
    spamProtection: true,
    liveChat: false,
    aiFirstResponder: false,
  };
}

/** The saved settings; the first read stores the defaults, so the embed key stays the same from then on. */
export async function readWidgetSettings(db: Db, workspaceId: Id, now: Date): Promise<StoredWidgetSettings> {
  const saved = await readSettingsDocument<StoredWidgetSettings>(db, workspaceId, "widget");
  if (saved) {
    return saved;
  }
  const settings = defaultSettings();
  await writeSettingsDocument(db, workspaceId, "widget", settings, now);
  return settings;
}

/** Saves the fields given, everything but the embed key; the rest stay as saved now. Allowed sites are kept once each, in the order they were added. */
export async function saveWidgetSettings(db: Db, workspaceId: Id, changes: Partial<WidgetSettingsInput>, now: Date): Promise<StoredWidgetSettings> {
  const current = await readWidgetSettings(db, workspaceId, now);
  const input: WidgetSettingsInput = { ...current, ...changes };
  const settings: StoredWidgetSettings = {
    enabled: input.enabled,
    embedKey: current.embedKey,
    allowedDomains: [...new Set(input.allowedDomains)],
    layout: input.layout,
    position: input.position,
    launcherLabel: input.launcherLabel,
    welcomeMessage: input.welcomeMessage,
    articleSuggestions: input.articleSuggestions,
    aiAnswers: input.aiAnswers,
    nameField: input.nameField,
    subjectField: input.subjectField,
    attachments: input.attachments,
    spamProtection: input.spamProtection,
    liveChat: input.liveChat,
    aiFirstResponder: input.aiFirstResponder,
  };
  await writeSettingsDocument(db, workspaceId, "widget", settings, now);
  return settings;
}

/** Whether the workspace's widget is on, without storing the defaults for one that never opened its settings. */
export async function isWidgetEnabled(db: Db, workspaceId: Id): Promise<boolean> {
  const saved = await readSettingsDocument<StoredWidgetSettings>(db, workspaceId, "widget");
  return saved?.enabled ?? defaultSettings().enabled;
}

/** Puts a site on the allowed websites, unless one there covers it already. Every other setting stays as it is. */
export async function allowWidgetSite(db: Db, workspaceId: Id, hostname: string, now: Date): Promise<StoredWidgetSettings> {
  const current = await readWidgetSettings(db, workspaceId, now);
  if (isAllowedHost(hostname, current.allowedDomains)) {
    return current;
  }
  const settings: StoredWidgetSettings = { ...current, allowedDomains: [...current.allowedDomains, allowedDomainFor(hostname)] };
  await writeSettingsDocument(db, workspaceId, "widget", settings, now);
  return settings;
}
