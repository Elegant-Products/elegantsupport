import type { HelpCentreSettings } from "../../../shared/types";
import { readStored, writeStored } from "../../lib/storage";
import { helpCentreLink } from "../../help-centre/paths";
import type { HelpCentreSettingsInput } from "../client";
import * as data from "./fixtures";

/**
 * The mock's help centre settings.
 *
 * The dashboard opens the help centre in a new tab, and every tab has its own
 * in-memory mock. So the settings an agent saves are kept in this browser,
 * the way appearance is, or the preview tab would show the seeded ones.
 * The address isn't kept: it follows the cloud's custom domain, which resets
 * on reload like the rest of the mock.
 */

const SETTINGS_KEY = "es-mock-help-centre";

/** Self-hosted installs serve the help centre at /help on their own address. So does the dummy. */
function defaultAddress(): string {
  return `${window.location.origin}${helpCentreLink("")}`;
}

function loadSavedSettings(): HelpCentreSettingsInput {
  const raw = readStored(SETTINGS_KEY);
  if (!raw) {
    return structuredClone(data.helpCentreSettings);
  }
  try {
    return { ...structuredClone(data.helpCentreSettings), ...(JSON.parse(raw) as Partial<HelpCentreSettingsInput>) };
  } catch {
    return structuredClone(data.helpCentreSettings);
  }
}

let settings: HelpCentreSettings = { ...loadSavedSettings(), url: defaultAddress() };

export function helpCentreSettings(): HelpCentreSettings {
  return settings;
}

export function saveHelpCentreSettings(input: HelpCentreSettingsInput): HelpCentreSettings {
  settings = { ...input, url: settings.url };
  writeStored(SETTINGS_KEY, JSON.stringify(input));
  return settings;
}

/** The cloud's custom domain moves the help centre to its own host once it is live; removing it moves the help centre back. */
export function setHelpCentreHost(hostname: string | null): void {
  if (hostname === null) {
    settings = { ...settings, url: defaultAddress() };
    return;
  }
  settings = { ...settings, url: `https://${hostname}` };
}

/**
 * The address the dashboard opens for a help-centre page, given its path
 * from helpCentrePaths. Production goes to the help centre's own address
 * (settings.url); the dummy has no such host, so it opens its /help route.
 */
export function helpCentreHref(current: HelpCentreSettings, path: string): string {
  // Only the production client needs the address; the dummy always opens its own route.
  void current;
  return helpCentreLink(path);
}
