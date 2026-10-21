import type { KeyboardEvent, ReactNode } from "react";
import { NavLink } from "react-router";
import { cx } from "../lib/cx";

/**
 * A row of tabs that are links, for pages split into sub-pages such as
 * People → Staff → Agents, Roles, Teams. The tab for the current page is
 * highlighted. Tab moves into the row; Left/Right, Home and End move between tabs.
 */

export interface TabItem {
  to: string;
  label: string;
  icon?: ReactNode;
}

const NEXT_KEYS = ["ArrowRight", "ArrowDown"];
const PREVIOUS_KEYS = ["ArrowLeft", "ArrowUp"];

function tabLinks(row: HTMLElement): HTMLAnchorElement[] {
  return Array.from(row.querySelectorAll<HTMLAnchorElement>("a"));
}

/** Which tab the key moves to, or -1 when the key isn't a tab-moving key. */
function targetIndex(key: string, current: number, count: number): number {
  if (NEXT_KEYS.includes(key)) {
    return (current + 1) % count;
  }
  if (PREVIOUS_KEYS.includes(key)) {
    return (current - 1 + count) % count;
  }
  if (key === "Home") {
    return 0;
  }
  if (key === "End") {
    return count - 1;
  }
  return -1;
}

function moveFocus(event: KeyboardEvent<HTMLElement>) {
  const links = tabLinks(event.currentTarget);
  const current = links.findIndex((link) => link === document.activeElement);
  if (current === -1) {
    return;
  }
  const next = targetIndex(event.key, current, links.length);
  if (next === -1) {
    return;
  }
  event.preventDefault();
  links[next].focus();
}

export function Tabs({ label, tabs }: { label: string; tabs: TabItem[] }) {
  return (
    <nav aria-label={label} onKeyDown={moveFocus} className="flex flex-wrap gap-1 border-b border-line pb-2">
      {tabs.map((tab) => (
        <NavLink
          key={tab.to}
          to={tab.to}
          className={({ isActive }) =>
            cx(
              "inline-flex h-8 items-center gap-2 rounded-md px-3 text-[13px] font-medium transition-colors",
              isActive ? "bg-brand-50 text-brand-ink" : "text-text hover:bg-sunken",
            )
          }
        >
          {tab.icon ? <span className="flex shrink-0">{tab.icon}</span> : null}
          {tab.label}
        </NavLink>
      ))}
    </nav>
  );
}
