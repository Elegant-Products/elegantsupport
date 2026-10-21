import { useEffect } from "react";
import { useChangePreferences, usePreferences } from "../api/queries";
import { applyAppearance, resolveScheme } from "./theme";

/**
 * The signed-in agent's appearance, and a way to change it. Changes show
 * straight away and then save (see useChangePreferences); if saving fails,
 * the colours go back to what was saved and `saveFailed` is true.
 */
export function useAppearance() {
  const preferences = usePreferences();
  const { change, saveFailed } = useChangePreferences();

  // Saved preferences win over what this browser remembered.
  useEffect(() => {
    if (preferences.data) {
      applyAppearance(preferences.data);
    }
  }, [preferences.data]);

  /** Light to dark and back. "Match system" switches to the opposite of what shows now. */
  function toggleScheme() {
    if (!preferences.data) {
      return;
    }
    const showing = resolveScheme(preferences.data.scheme);
    change({ scheme: showing === "dark" ? "light" : "dark" });
  }

  return {
    appearance: preferences.data,
    isPending: preferences.isPending,
    isError: preferences.isError,
    isFetching: preferences.isFetching,
    retry: () => void preferences.refetch(),
    change,
    toggleScheme,
    saveFailed,
  };
}
