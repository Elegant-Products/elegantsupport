import { useEffect, useSyncExternalStore } from "react";
import { useChangePreferences, usePreferences } from "../api/queries";
import { applyAppearance, resolveScheme, subscribeToSystemScheme, systemPrefersDark } from "./theme";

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

  // Re-render when the operating system switches, so shownScheme stays right under "Match system".
  useSyncExternalStore(subscribeToSystemScheme, systemPrefersDark);

  /** Light or dark: what the dashboard shows now. Undefined until the preferences load. */
  let shownScheme: "light" | "dark" | undefined;
  if (preferences.data) {
    shownScheme = resolveScheme(preferences.data.scheme);
  }

  /** Light to dark and back. "Match system" switches to the opposite of what shows now. */
  function toggleScheme() {
    if (!shownScheme) {
      return;
    }
    change({ scheme: shownScheme === "dark" ? "light" : "dark" });
  }

  return {
    appearance: preferences.data,
    isPending: preferences.isPending,
    isError: preferences.isError,
    isFetching: preferences.isFetching,
    retry: () => void preferences.refetch(),
    change,
    shownScheme,
    toggleScheme,
    saveFailed,
  };
}
