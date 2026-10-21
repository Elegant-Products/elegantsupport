import type { ShortcutAction } from "../extensions";
import { checkCombo } from "./combo";

/**
 * An agent's bindings: the registered defaults plus the overrides saved in
 * their preferences. Two actions never share a combo.
 */

/** Action id → combo. An action missing here has no shortcut. */
export type Bindings = Record<string, string>;

/** The combo an action ends up with: its override, or its default. */
function comboFor(action: ShortcutAction, overrides: Bindings): string {
  return overrides[action.id] ?? action.defaultCombo;
}

/** The first override whose combo another action also has, or null when every combo is unique. */
function findClashingOverride(actions: ShortcutAction[], overrides: Bindings): string | null {
  const owners = new Map<string, number>();
  for (const action of actions) {
    const combo = comboFor(action, overrides);
    owners.set(combo, (owners.get(combo) ?? 0) + 1);
  }
  for (const [actionId, combo] of Object.entries(overrides)) {
    if ((owners.get(combo) ?? 0) > 1) {
      return actionId;
    }
  }
  return null;
}

/**
 * Saved overrides made safe to use: drops unknown actions, combos that can't
 * be bound, overrides equal to the default, and overrides that clash with
 * another action. Dropping one puts its action back on its default, which can
 * clash in turn, so it repeats until nothing clashes.
 */
export function cleanOverrides(actions: ShortcutAction[], saved: Bindings): Bindings {
  const kept: Bindings = {};
  for (const action of actions) {
    const combo = saved[action.id];
    if (combo === undefined || combo === action.defaultCombo) {
      continue;
    }
    if (checkCombo(combo) !== "ok") {
      continue;
    }
    kept[action.id] = combo;
  }

  let clashing = findClashingOverride(actions, kept);
  while (clashing !== null) {
    delete kept[clashing];
    clashing = findClashingOverride(actions, kept);
  }
  return kept;
}

/**
 * Every action's combo. If two defaults clash (an extension picked a combo
 * that is already taken), the action that comes first keeps it.
 */
export function resolveBindings(actions: ShortcutAction[], overrides: Bindings): Bindings {
  const bindings: Bindings = {};
  const taken = new Set<string>();
  for (const action of actions) {
    const combo = comboFor(action, overrides);
    if (taken.has(combo)) {
      continue;
    }
    taken.add(combo);
    bindings[action.id] = combo;
  }
  return bindings;
}

/** The overrides after giving an action a combo. Giving it its default removes the override. */
export function withBinding(actions: ShortcutAction[], overrides: Bindings, actionId: string, combo: string): Bindings {
  const next: Bindings = { ...overrides };
  const action = actions.find((item) => item.id === actionId);
  if (!action || combo === action.defaultCombo) {
    delete next[actionId];
  } else {
    next[actionId] = combo;
  }
  return next;
}

/** The action that already uses this combo, other than `exceptActionId`. */
export function actionUsingCombo(bindings: Bindings, combo: string, exceptActionId: string): string | null {
  for (const [actionId, bound] of Object.entries(bindings)) {
    if (bound === combo && actionId !== exceptActionId) {
      return actionId;
    }
  }
  return null;
}
