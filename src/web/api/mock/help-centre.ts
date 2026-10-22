import { HELP_CENTRE_ROUTE } from "../../../shared/help-centre";
import type { HelpCentreSettings, HelpCentreSettingsInput } from "../../../shared/types";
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

/** For an extension's custom domain: moves the help centre to its own host once it is live; null moves the help centre back. */
export function setHelpCentreHost(hostname: string | null): void {
  if (hostname === null) {
    settings = { ...settings, url: defaultAddress() };
    return;
  }
  settings = { ...settings, url: `https://${hostname}` };
}
