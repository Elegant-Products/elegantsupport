import type { TFunction } from "i18next";
import type { ShortcutAction } from "../extensions";
import type { Bindings } from "./bindings";
import { formatCombo } from "./format";

export interface ShortcutGroup {
  categoryKey: string;
  actions: ShortcutAction[];
}

/** Groups actions by category, in the order each category first appears (actions come sorted by order). */
export function groupByCategory(actions: ShortcutAction[]): ShortcutGroup[] {
  const groups: ShortcutGroup[] = [];
  for (const action of actions) {
    let group = groups.find((item) => item.categoryKey === action.categoryKey);
    if (!group) {
      group = { categoryKey: action.categoryKey, actions: [] };
      groups.push(group);
    }
    group.actions.push(action);
  }
  return groups;
}

/** Actions whose label, description, category or current combo contain the filter text. */
export function filterActions(actions: ShortcutAction[], bindings: Bindings, filter: string, t: TFunction): ShortcutAction[] {
  const needle = filter.trim().toLowerCase();
  if (needle === "") {
    return actions;
  }
  const matching: ShortcutAction[] = [];
  for (const action of actions) {
    const combo = bindings[action.id];
    const comboText = combo ? formatCombo(combo) : "";
    const haystack = [t(action.labelKey), t(action.descriptionKey), t(action.categoryKey), comboText].join(" ").toLowerCase();
    if (haystack.includes(needle)) {
      matching.push(action);
    }
  }
  return matching;
}
