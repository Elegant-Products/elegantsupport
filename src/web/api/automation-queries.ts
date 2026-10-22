import { useQuery, type QueryKey } from "@tanstack/react-query";
import { api } from "./index";
import { useApiMutation } from "./queries";

/** Business hours and automations: the hooks their settings, the widget preview and the inbox read through. */

export const automationKeys = {
  businessHours: ["business-hours"] as QueryKey,
};

export const useBusinessHours = () => useQuery({ queryKey: automationKeys.businessHours, queryFn: api.getBusinessHours });
export const useSaveBusinessHours = () => useApiMutation(api.saveBusinessHours, [automationKeys.businessHours]);
