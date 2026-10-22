import { createContext, type ComponentType, type RefObject } from "react";

/** One link in a SectionLayout's menu. */
export interface SectionLink {
  to: string;
  label: string;
  icon?: ComponentType<{ className?: string }>;
  /** Shown on the right of the link, like the number of items in a Trash tab. */
  count?: number;
}

export interface SectionGroup {
  label: string;
  links: SectionLink[];
}

/** What a SectionLayout tells the pages inside it. */
export interface SectionContextValue {
  /** The layout's title: "Settings", "People", "Trash". */
  title: string;
  /** Only the groups that have links. */
  groups: SectionGroup[];
  /** Narrow: no side menu, so the index lists the sections and each section's heading switches between them. */
  isNarrow: boolean;
  /** Set just before moving to another section, so its heading takes the focus when it arrives. */
  focusHeadingOnArrival: RefObject<boolean>;
}

/** Null outside a SectionLayout. */
export const SectionContext = createContext<SectionContextValue | null>(null);

/** Whether a link is the section the page shows: its own path, or a page inside it (a customer under Customers). */
export function isCurrentSection(link: SectionLink, pathname: string): boolean {
  return pathname === link.to || pathname.startsWith(`${link.to}/`);
}
