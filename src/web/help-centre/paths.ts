/**
 * The public help centre's pages. Each path is relative to the help centre's
 * address, so the same path works on the help-centre host in production and
 * under /help in this app.
 */
export const helpCentrePaths = {
  home: "",
  collection: (slug: string) => `/collections/${slug}`,
  article: (slug: string) => `/articles/${slug}`,
  search: (query: string) => `/search?q=${encodeURIComponent(query)}`,
};

/**
 * Where this app serves the help centre's routes. Production serves the
 * same pages at the root of the workspace's help-centre host.
 */
export const HELP_CENTRE_ROUTE = "/help";

/** A link inside this app to a help-centre page. */
export function helpCentreLink(path: string): string {
  return `${HELP_CENTRE_ROUTE}${path}`;
}

/** Opens the help centre even while it's turned off, for agents checking it before customers can see it. */
export const PREVIEW_PARAM = "preview";
