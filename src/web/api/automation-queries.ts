import { useMutation, useQuery, useQueryClient, type QueryKey } from "@tanstack/react-query";
import type { AutomationRule, Id } from "../../shared/types";
import { api } from "./index";
import { keys, useApiMutation } from "./queries";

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

/**
 * Changes the rule list straight away, then saves: a rule turned on or off,
 * or moved up or down, shows its new state without waiting. If saving fails,
 * the list goes back to what was saved and the mutation's error says why.
 */
function useOptimisticRuleChange<TInput>(save: (input: TInput) => Promise<unknown>, preview: (rules: AutomationRule[], input: TInput) => AutomationRule[]) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: save,
    onMutate: async (input: TInput) => {
      await queryClient.cancelQueries({ queryKey: automationKeys.rules });
      const before = queryClient.getQueryData<AutomationRule[]>(automationKeys.rules);
      if (before) {
        queryClient.setQueryData(automationKeys.rules, preview(before, input));
      }
      return { before };
    },
    onError: (_error, _input, context) => {
      if (context?.before) {
        queryClient.setQueryData(automationKeys.rules, context.before);
      }
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: automationKeys.rules }),
  });
}

function withRule(rules: AutomationRule[], changed: AutomationRule): AutomationRule[] {
  return rules.map((rule) => (rule.id === changed.id ? changed : rule));
}

function inOrder(rules: AutomationRule[], ruleIds: Id[]): AutomationRule[] {
  const ordered: AutomationRule[] = [];
  for (const ruleId of ruleIds) {
    const rule = rules.find((candidate) => candidate.id === ruleId);
    if (rule) {
      ordered.push(rule);
    }
  }
  return ordered;
}

/** Turns a rule on or off. */
export function useSetRuleEnabled() {
  return useOptimisticRuleChange((rule: AutomationRule) => api.saveAutomationRule(rule), withRule);
}

/** Saves a new order for the rules. */
export function useReorderRules() {
  return useOptimisticRuleChange((ruleIds: Id[]) => api.reorderAutomationRules(ruleIds), inOrder);
}
