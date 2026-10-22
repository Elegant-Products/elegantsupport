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

/** Opens the help centre even while it's turned off, for signed-in agents checking it before customers can see it. */
export const PREVIEW_PARAM = "preview";

/** Searches start at this many characters. */
export const MIN_HELP_CENTRE_SEARCH_LENGTH = 2;

/** Articles with at least this many headings get a table of contents. */
export const MIN_HEADINGS_FOR_CONTENTS = 3;

export const HELP_CENTRE_TITLE_MAX_LENGTH = 60;
export const HELP_CENTRE_INTRO_MAX_LENGTH = 200;
