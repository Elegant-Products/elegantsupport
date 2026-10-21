import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import type { AgentPreferences } from "../../shared/types";
import { keys, usePreferences, useSavePreferences } from "../api/queries";
import { applyAppearance } from "./theme";

/**
 * The signed-in agent's appearance, and a way to change it.
 * A change shows straight away (the cached preferences update too, so quick
 * clicks build on each other), then saves. If saving fails, the colours go
 * back to what was saved and `saveFailed` is true so the screen can say so.
 */
export function useAppearance() {
  const queryClient = useQueryClient();
  const preferences = usePreferences();
  const savePreferences = useSavePreferences();
  const [saveFailed, setSaveFailed] = useState(false);

  // Saved preferences win over what this browser remembered.
  useEffect(() => {
    if (preferences.data) {
      applyAppearance(preferences.data);
    }
  }, [preferences.data]);

  function change(next: AgentPreferences) {
    const previous = preferences.data;
    setSaveFailed(false);
    queryClient.setQueryData(keys.preferences, next);
    savePreferences.mutate(next, {
      onError: () => {
        setSaveFailed(true);
        if (previous) {
          queryClient.setQueryData(keys.preferences, previous);
        }
      },
    });
  }

  return {
    appearance: preferences.data,
    isPending: preferences.isPending,
    isError: preferences.isError,
    isFetching: preferences.isFetching,
    retry: () => void preferences.refetch(),
    change,
    saveFailed,
  };
}
