import type { ApiClient } from "../client";
import { notBuilt } from "./not-built";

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
  getWidgetSettings: () => notBuilt("getWidgetSettings"),
  saveWidgetSettings: () => notBuilt("saveWidgetSettings"),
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
  getAiSettings: () => notBuilt("getAiSettings"),
  saveAiSettings: () => notBuilt("saveAiSettings"),
};
