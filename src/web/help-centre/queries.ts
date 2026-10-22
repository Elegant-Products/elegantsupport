import { useQuery, type QueryKey } from "@tanstack/react-query";
import { api } from "../api";
import { useApiMutation } from "../api/queries";

/** The help centre's data: its settings for agents, and the public pages customers read. */

export const helpCentreKeys = {
  all: ["help-centre"] as QueryKey,
  settings: ["help-centre", "settings"] as QueryKey,
};

export const useHelpCentreSettings = () => useQuery({ queryKey: helpCentreKeys.settings, queryFn: api.getHelpCentreSettings });

/** Refreshes the public pages too, since the title, intro and collections show on them. */
export const useSaveHelpCentreSettings = () => useApiMutation(api.saveHelpCentreSettings, [helpCentreKeys.all]);
