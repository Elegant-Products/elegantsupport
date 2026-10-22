import type { TFunction } from "i18next";
import { HELP_CENTRE_ROUTE, PREVIEW_PARAM } from "../../shared/help-centre";
import type { HelpCentreSite } from "../../shared/types";

/** What every help-centre page renders with. */
export interface PageContext {
  site: HelpCentreSite;
  t: TFunction;
  /** The workspace's language, for <html lang> and dates. */
  language: string;
  /** A signed-in agent looking at the help centre while it's off. Links keep the preview on, and nothing counts as a reader's visit. */
  preview: boolean;
}

/** A link to a help-centre page, given its path from helpCentrePaths. While previewing, the link keeps the preview on. */
export function pageLink(page: PageContext, path: string): string {
  const href = `${HELP_CENTRE_ROUTE}${path}`;
  if (!page.preview) {
    return href;
  }
  const separator = href.includes("?") ? "&" : "?";
  return `${href}${separator}${PREVIEW_PARAM}=1`;
}

/** "20 Oct 2026", in the workspace's language. */
export function formatDate(page: PageContext, iso: string): string {
  return new Intl.DateTimeFormat(page.language, { day: "numeric", month: "short", year: "numeric" }).format(new Date(iso));
}
