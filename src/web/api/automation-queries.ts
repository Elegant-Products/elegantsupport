import { useQuery, type QueryKey } from "@tanstack/react-query";
import type { AutomationRule } from "../../shared/types";
import { api } from "./index";
import { inIdOrder } from "../lib/reorder";
import { keys, useApiMutation, useOptimisticMutation } from "./queries";

/** Business hours and automations: the hooks their settings, the widget preview and the inbox read through. */

export const automationKeys = {
  businessHours: ["business-hours"] as QueryKey,
  rules: ["automation-rules"] as QueryKey,
  autoClose: ["auto-close"] as QueryKey,
};

export const useBusinessHours = () => useQuery({ queryKey: automationKeys.businessHours, queryFn: api.getBusinessHours });
export const useSaveBusinessHours = () => useApiMutation(api.saveBusinessHours, [automationKeys.businessHours]);

export const useAutoClose = () => useQuery({ queryKey: automationKeys.autoClose, queryFn: api.getAutoClose });
/** Saving can close tickets straight away, so the ticket lists and counts refresh too. */
export const useSaveAutoClose = () => useApiMutation(api.saveAutoClose, [automationKeys.autoClose, keys.tickets, keys.inboxCounts]);

export const useAutomationRules = () => useQuery({ queryKey: automationKeys.rules, queryFn: api.listAutomationRules });
export const useSaveAutomationRule = () => useApiMutation(api.saveAutomationRule, [automationKeys.rules]);

function withRule(rules: AutomationRule[], changed: AutomationRule): AutomationRule[] {
  return rules.map((rule) => (rule.id === changed.id ? changed : rule));
}

/** Turns a rule on or off, shown straight away. */
export function useSetRuleEnabled() {
  return useOptimisticMutation(api.saveAutomationRule, automationKeys.rules, withRule);
}

/** Saves a new order for the rules, shown straight away. */
export function useReorderRules() {
  return useOptimisticMutation(api.reorderAutomationRules, automationKeys.rules, inIdOrder<AutomationRule>);
}
