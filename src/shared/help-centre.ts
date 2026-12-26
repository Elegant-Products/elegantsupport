/**
 * The public help centre's addresses and limits, shared by the dashboard (its
 * links and Settings → Help centre) and the Worker that renders the pages.
 */

/**
 * The help centre's pages. Each path is relative to the help centre's
 * address, so the same path works on a help-centre host and under /help.
 */
export const helpCentrePaths = {
  home: "",
  collection: (slug: string) => `/collections/${slug}`,
  article: (slug: string) => `/articles/${slug}`,
  search: (query: string) => `/search?q=${encodeURIComponent(query)}`,
  /** Every article's text, for the search box to search in the browser. */
  searchIndex: "/search/index.json",
  /** Every page for search engines (help-centre/sitemap.ts). */
  sitemap: "/sitemap.xml",
  /** Contact us, with the message started, e.g. with what the reader searched for. */
  contact: (message = "") => {
    if (message === "") {
      return "/contact";
    }
    return `/contact?message=${encodeURIComponent(message)}`;
  },
};

/** Where the Worker serves the help centre on the install's own address. */
export const HELP_CENTRE_ROUTE = "/help";

/** A preview link's token, as in /help?preview=<token>: opens the help centre even while it's off (Settings → Help centre → Preview). */
export const PREVIEW_PARAM = "preview";

/** How long a help-centre preview link works. The server sets the expiry from it; Settings says it. */
export const PREVIEW_LINK_MINUTES = 10;

/** Articles with at least this many headings get a table of contents. */
export const MIN_HEADINGS_FOR_CONTENTS = 3;

export const HELP_CENTRE_TITLE_MAX_LENGTH = 60;
export const HELP_CENTRE_INTRO_MAX_LENGTH = 200;
