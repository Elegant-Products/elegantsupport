import { allowedDomainFor } from "../../../shared/site-connection";
import type { StoredWidgetSettings, WidgetSettings, WidgetSite } from "../../../shared/types";
import { isAllowedHost } from "../../../shared/widget";
import { store } from "./store";

/** The install serves widget.js at its own address (APP_URL on the Worker). So does the dummy. */
export function withScriptUrl(settings: StoredWidgetSettings): WidgetSettings {
  return { ...settings, scriptUrl: `${window.location.origin}/widget.js` };
}

/** How many times the list is read before the mock pretends the snippet was pasted into a newly allowed website. */
const LOOKS_BEFORE_INSTALLED = 4;
let looks = 0;

/** No real website calls the mock, so after a few looks the first allowed website counts as installed. */
function pretendToInstall(): void {
  const [firstDomain] = store.widgetSettings.allowedDomains;
  if (store.widgetSites.length > 0 || firstDomain === undefined) {
    return;
  }
  looks += 1;
  if (looks >= LOOKS_BEFORE_INSTALLED) {
    store.widgetSites = [{ hostname: firstDomain, lastSeenAt: new Date().toISOString() }];
  }
}

export function listWidgetSites(): WidgetSite[] {
  pretendToInstall();
  const sites: WidgetSite[] = [];
  for (const site of store.widgetSites) {
    sites.push({ ...site, allowed: isAllowedHost(site.hostname, store.widgetSettings.allowedDomains) });
  }
  return sites;
}

export function allowWidgetSite(hostname: string): WidgetSettings {
  const { allowedDomains } = store.widgetSettings;
  if (!isAllowedHost(hostname, allowedDomains)) {
    store.widgetSettings = { ...store.widgetSettings, allowedDomains: [...allowedDomains, allowedDomainFor(hostname)] };
  }
  return withScriptUrl(store.widgetSettings);
}

/** Whether a website that may show the widget has it, as the Worker's widgetProgressOf decides. */
export function liveWidgetSite(): string | null {
  for (const site of store.widgetSites) {
    if (store.widgetSettings.enabled && isAllowedHost(site.hostname, store.widgetSettings.allowedDomains)) {
      return site.hostname;
    }
  }
  return null;
}
