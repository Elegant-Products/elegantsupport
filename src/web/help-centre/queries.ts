import { useQuery } from "@tanstack/react-query";
import { api } from "../api";
import { keys, useApiMutation } from "../api/queries";

/** The help centre's settings, for agents. The public help centre itself is pages the Worker renders. */

export const helpCentreKeys = {
  all: keys.helpCentre,
  settings: keys.helpCentreSettings,
};

export const useHelpCentreSettings = () => useQuery({ queryKey: helpCentreKeys.settings, queryFn: api.getHelpCentreSettings });

export const useSaveHelpCentreSettings = () => useApiMutation(api.saveHelpCentreSettings, [helpCentreKeys.all]);
