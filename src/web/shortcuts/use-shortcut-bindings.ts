import { usePreferences } from "../api/queries";
import { getShortcutActions } from "../extensions";
import { cleanOverrides, resolveBindings } from "./bindings";

/**
 * The signed-in agent's shortcuts: every registered action, the overrides
 * they saved (checked and cleaned), and the combo each action ends up with.
 * Until preferences load, every action uses its default.
 */
export function useShortcutBindings() {
  const preferences = usePreferences();
  const actions = getShortcutActions();
  const saved = preferences.data ? preferences.data.shortcuts : {};
  const overrides = cleanOverrides(actions, saved);
  const bindings = resolveBindings(actions, overrides);

  return { actions, overrides, bindings, preferences };
}
