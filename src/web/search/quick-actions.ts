import type { TFunction } from "i18next";
import { Settings } from "lucide-react";
import { getCommands, getSettingsSections, type Command, type CommandContext, type CommandTarget } from "../extensions";
import type { Bindings } from "../shortcuts/bindings";
import type { PaletteChoice, PaletteItem } from "./palette-items";

/**
 * Quick actions: the registered commands, plus one "Settings › …" entry for
 * every settings section that no command already opens.
 */

const MAX_QUICK_ACTIONS = 6;

/** Shown before the agent types anything. */
const SUGGESTED_IDS = ["inboxViews.mine", "newArticle", "toggleTheme", "shortcuts"];

interface QuickAction {
  item: PaletteItem;
  /** Title and keywords, lowercased, for matching. */
  searchText: string;
}

function choiceFor(target: CommandTarget): PaletteChoice {
  if (target.kind === "navigate") {
    return { kind: "navigate", path: target.path };
  }
  return { kind: "shortcut", actionId: target.actionId };
}

/** The command's title key: its fixed one, or the one its function picks for the app's current state. */
function titleKeyOf(command: Command, context: CommandContext): string {
  if (typeof command.titleKey === "function") {
    return command.titleKey(context);
  }
  return command.titleKey;
}

function buildQuickActions(t: TFunction, bindings: Bindings, context: CommandContext): QuickAction[] {
  const actions: QuickAction[] = [];
  const openedPaths = new Set<string>();

  for (const command of getCommands()) {
    const title = t(titleKeyOf(command, context));
    const keywords = command.keywordsKey ? t(command.keywordsKey) : "";
    if (command.target.kind === "navigate") {
      openedPaths.add(command.target.path);
    }
    const choice = choiceFor(command.target);
    const combo = command.shortcutId ? bindings[command.shortcutId] : undefined;
    actions.push({
      item: { id: `command:${command.id}`, title, icon: command.icon, combo, choice },
      searchText: `${title} ${keywords}`.toLowerCase(),
    });
  }

  for (const section of getSettingsSections()) {
    const path = `/settings/${section.path}`;
    if (openedPaths.has(path)) {
      continue;
    }
    const title = t("search:settingsSection", { name: t(section.labelKey) });
    actions.push({
      item: { id: `settings:${section.id}`, title, icon: Settings, choice: { kind: "navigate", path } },
      searchText: title.toLowerCase(),
    });
  }
  return actions;
}

/** Every word of the query has to appear somewhere in the title or keywords. */
function matchesEveryWord(searchText: string, words: string[]): boolean {
  for (const word of words) {
    if (!searchText.includes(word)) {
      return false;
    }
  }
  return true;
}

export function matchQuickActions(query: string, t: TFunction, bindings: Bindings, context: CommandContext): PaletteItem[] {
  const words = query
    .toLowerCase()
    .split(/\s+/)
    .filter((word) => word !== "");
  const matches: PaletteItem[] = [];
  for (const action of buildQuickActions(t, bindings, context)) {
    if (matchesEveryWord(action.searchText, words)) {
      matches.push(action.item);
    }
  }
  return matches.slice(0, MAX_QUICK_ACTIONS);
}

export function suggestedQuickActions(t: TFunction, bindings: Bindings, context: CommandContext): PaletteItem[] {
  const suggested: PaletteItem[] = [];
  const all = buildQuickActions(t, bindings, context);
  for (const id of SUGGESTED_IDS) {
    const action = all.find((item) => item.item.id === `command:${id}`);
    if (action) {
      suggested.push(action.item);
    }
  }
  return suggested;
}
