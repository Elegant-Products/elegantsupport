import type {
  AiSettings,
  AutoCloseSettings,
  AutomationRule,
  BusinessHours,
  CustomerRating,
  SatisfactionSettings,
  WidgetSettings,
  WidgetSite,
} from "../../../shared/types";
import type { ApiClient } from "../client";
import { requestJson } from "./request";

/** Workspace settings: the widget, satisfaction ratings, business hours, automations, auto-close and the AI teammate. */
export const settingsApi: Pick<
  ApiClient,
  | "getWidgetSettings"
  | "saveWidgetSettings"
  | "listWidgetSites"
  | "allowWidgetSite"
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
  saveWidgetSettings: (changes) => requestJson<WidgetSettings>("PUT", "/settings/widget", changes),
  listWidgetSites: () => requestJson<WidgetSite[]>("GET", "/settings/widget/sites"),
  allowWidgetSite: (hostname) => requestJson<WidgetSettings>("POST", "/settings/widget/allowed-sites", { hostname }),
  getSatisfactionSettings: () => requestJson<SatisfactionSettings>("GET", "/settings/satisfaction"),
  saveSatisfactionSettings: (changes) => requestJson<SatisfactionSettings>("PUT", "/settings/satisfaction", changes),
  listCustomerRatings: (customerId) => requestJson<CustomerRating[]>("GET", `/customers/${encodeURIComponent(customerId)}/ratings`),
  getBusinessHours: () => requestJson<BusinessHours>("GET", "/settings/business-hours"),
  saveBusinessHours: (changes) => requestJson<BusinessHours>("PUT", "/settings/business-hours", changes),
  listAutomationRules: () => requestJson<AutomationRule[]>("GET", "/automation-rules"),
  saveAutomationRule: (input) => requestJson<AutomationRule>("POST", "/automation-rules", input),
  reorderAutomationRules: (ruleIds) => requestJson<AutomationRule[]>("PUT", "/automation-rules/order", { ruleIds }),
  getAutoClose: () => requestJson<AutoCloseSettings>("GET", "/settings/auto-close"),
  saveAutoClose: (changes) => requestJson<AutoCloseSettings>("PUT", "/settings/auto-close", changes),
  getAiSettings: () => requestJson<AiSettings>("GET", "/settings/ai"),
  saveAiSettings: (changes) => requestJson<AiSettings>("PUT", "/settings/ai", changes),
};
