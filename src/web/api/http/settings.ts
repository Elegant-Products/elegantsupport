import type { AiSettings, AutoCloseSettings, AutomationRule, BusinessHours, CustomerRating, SatisfactionSettings, WidgetSettings } from "../../../shared/types";
import type { ApiClient } from "../client";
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
  getSatisfactionSettings: () => requestJson<SatisfactionSettings>("GET", "/settings/satisfaction"),
  saveSatisfactionSettings: (settings) => requestJson<SatisfactionSettings>("PUT", "/settings/satisfaction", settings),
  listCustomerRatings: (customerId) => requestJson<CustomerRating[]>("GET", `/customers/${encodeURIComponent(customerId)}/ratings`),
  getBusinessHours: () => requestJson<BusinessHours>("GET", "/settings/business-hours"),
  saveBusinessHours: (hours) => requestJson<BusinessHours>("PUT", "/settings/business-hours", hours),
  listAutomationRules: () => requestJson<AutomationRule[]>("GET", "/automation-rules"),
  saveAutomationRule: (input) => requestJson<AutomationRule>("POST", "/automation-rules", input),
  reorderAutomationRules: (ruleIds) => requestJson<AutomationRule[]>("PUT", "/automation-rules/order", { ruleIds }),
  getAutoClose: () => requestJson<AutoCloseSettings>("GET", "/settings/auto-close"),
  saveAutoClose: (settings) => requestJson<AutoCloseSettings>("PUT", "/settings/auto-close", settings),
  getAiSettings: () => requestJson<AiSettings>("GET", "/settings/ai"),
  saveAiSettings: (input) => requestJson<AiSettings>("PUT", "/settings/ai", input),
};
