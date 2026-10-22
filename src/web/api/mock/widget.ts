import type { StoredWidgetSettings, WidgetSettings } from "../../../shared/types";

/** The install serves widget.js at its own address (APP_URL on the Worker). So does the dummy. */
export function withScriptUrl(settings: StoredWidgetSettings): WidgetSettings {
  return { ...settings, scriptUrl: `${window.location.origin}/widget.js` };
}
