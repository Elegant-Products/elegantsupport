import { HELP_CENTRE_ROUTE } from "../../../shared/help-centre";
import type { HelpCentrePreview, HelpCentreSettings, HelpCentreSettingsInput } from "../../../shared/types";
import * as data from "./fixtures";

/**
 * The mock's help-centre settings. The help centre itself is pages the Worker
 * renders from the local database (npm run db:seed:local), so on the mock the
 * settings saved here don't change what /help shows.
 */

/** Self-hosted installs serve the help centre at /help on their own address. So does the dummy. */
function defaultAddress(): string {
  return `${window.location.origin}${HELP_CENTRE_ROUTE}`;
}

let settings: HelpCentreSettings = { ...structuredClone(data.helpCentreSettings), url: defaultAddress() };

export function helpCentreSettings(): HelpCentreSettings {
  return settings;
}

export function saveHelpCentreSettings(input: HelpCentreSettingsInput): HelpCentreSettings {
  settings = { ...input, url: settings.url };
  return settings;
}

/** For a host that gives each help centre its own hostname, like the cloud's subdomains and custom domains: /help on that host, as the Worker serves it. */
export function setHelpCentreHost(hostname: string): void {
  settings = { ...settings, url: `https://${hostname}${HELP_CENTRE_ROUTE}` };
}

/**
 * The mock makes no preview tokens: Preview opens the Worker's /help beside it, as
 * "View help centre" does, which shows the local database's help centre.
 */
export function helpCentrePreview(): HelpCentrePreview {
  return { url: defaultAddress() };
}

/** A deleted category leaves the public list, as the Worker does. */
export function forgetPublicCategory(categoryId: string): void {
  settings = { ...settings, publicCategoryIds: settings.publicCategoryIds.filter((id) => id !== categoryId) };
}
