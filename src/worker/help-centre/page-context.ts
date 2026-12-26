import type { TFunction } from "i18next";
import type { HelpCentreSite } from "../../shared/types";

/** What every help-centre page renders with. */
export interface PageContext {
  site: HelpCentreSite;
  t: TFunction;
  /** The workspace's language, for <html lang> and dates. */
  language: string;
  /**
   * An agent looking at the help centre while it's off, through a preview link. The
   * preview cookie keeps it on from page to page (preview-cookie.ts), so links stay
   * the same as readers'. Nothing counts as a reader's visit.
   */
  preview: boolean;
}

/** Where the help centre's pages start on its host: "/help" on an install's own address, "" for a help centre with a host of its own. */
function basePathOf(site: HelpCentreSite): string {
  const { pathname } = new URL(site.url);
  if (pathname === "/") {
    return "";
  }
  return pathname;
}

/** A link to a help-centre page, given its path from helpCentrePaths. */
export function pageLink(page: PageContext, path: string): string {
  const link = `${basePathOf(page.site)}${path}`;
  if (link === "") {
    return "/";
  }
  return link;
}

/** "20 Oct 2026", in the workspace's language. */
export function formatDate(page: PageContext, iso: string): string {
  return new Intl.DateTimeFormat(page.language, { day: "numeric", month: "short", year: "numeric" }).format(new Date(iso));
}
