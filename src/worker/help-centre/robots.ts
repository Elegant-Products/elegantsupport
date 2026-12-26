import { HELP_CENTRE_ROUTE, helpCentrePaths } from "../../shared/help-centre";

/**
 * /robots.txt on a help centre's address: everything may be crawled, and here is the
 * sitemap, so search engines find every article without anyone submitting it. `origin`
 * is the address it was asked on, like "https://help.example.com".
 */
export function helpCentreRobots(origin: string): Response {
  const sitemap = `${origin}${HELP_CENTRE_ROUTE}${helpCentrePaths.sitemap}`;
  return new Response(`User-agent: *\nAllow: /\n\nSitemap: ${sitemap}\n`, { headers: { "Content-Type": "text/plain; charset=utf-8" } });
}
