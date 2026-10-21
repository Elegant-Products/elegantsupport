import type { ComponentType } from "react";

/** What choosing a palette row does. Rows are plain data; the palette runs the choice. */
export type PaletteChoice =
  | { kind: "navigate"; path: string }
  | { kind: "shortcut"; actionId: string }
  | { kind: "savedReply"; name: string; body: string }
  | { kind: "recentSearch"; query: string };

export interface PaletteItem {
  /** Unique across the whole list. */
  id: string;
  title: string;
  excerpt?: string;
  subtitle?: string;
  icon?: ComponentType<{ className?: string }>;
  /** Shows initials in a coloured circle instead of an icon. */
  avatarName?: string;
  /** The shortcut shown on the right. */
  combo?: string;
  choice: PaletteChoice;
}

export interface PaletteGroup {
  id: string;
  label: string;
  items: PaletteItem[];
  /** A small text button next to the heading, like "Clear" on recent searches. */
  headingAction?: { label: string; onClick: () => void };
}

/** Every row in display order, so the arrow keys can move through the groups as one list. */
export function flattenGroups(groups: PaletteGroup[]): PaletteItem[] {
  const items: PaletteItem[] = [];
  for (const group of groups) {
    items.push(...group.items);
  }
  return items;
}
