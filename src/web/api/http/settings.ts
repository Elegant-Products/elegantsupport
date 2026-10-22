import type { AiSettings, WidgetSettings } from "../../../shared/types";
import type { ApiClient } from "../client";
import { notBuilt } from "./not-built";
import { requestJson } from "./request";

/** Workspace settings: the widget, satisfaction ratings, business hours, automations, auto-close and the AI teammate. */
export const settingsApi: Pick<
  ApiClient,
  | "getWidgetSettings"
  | "saveWidgetSettings"
  | "getSatisfactionSettings"
  | "saveSatisfactionSettings"
  | "listCustomerRatings"
  | "getBusinessHours"
  | "saveBusinessHours"
  | "listAutomationRules"
  | "saveAutomationRule"
  | "reorderAutomationRules"
  | "getAutoClose"
  | "saveAutoClose"
  | "getAiSettings"
  | "saveAiSettings"
> = {
  getWidgetSettings: () => requestJson<WidgetSettings>("GET", "/settings/widget"),
  saveWidgetSettings: (settings) => requestJson<WidgetSettings>("PUT", "/settings/widget", settings),
  getSatisfactionSettings: () => notBuilt("getSatisfactionSettings"),
  saveSatisfactionSettings: () => notBuilt("saveSatisfactionSettings"),
  listCustomerRatings: () => notBuilt("listCustomerRatings"),
  getBusinessHours: () => notBuilt("getBusinessHours"),
  saveBusinessHours: () => notBuilt("saveBusinessHours"),
  listAutomationRules: () => notBuilt("listAutomationRules"),
  saveAutomationRule: () => notBuilt("saveAutomationRule"),
  reorderAutomationRules: () => notBuilt("reorderAutomationRules"),
  getAutoClose: () => notBuilt("getAutoClose"),
  saveAutoClose: () => notBuilt("saveAutoClose"),
  getAiSettings: () => requestJson<AiSettings>("GET", "/settings/ai"),
  saveAiSettings: (input) => requestJson<AiSettings>("PUT", "/settings/ai", input),
};
