import { helpCentrePaths } from "../../shared/help-centre";

/**
 * /robots.txt on a help centre's address: everything may be crawled, and here is the
 * sitemap, so search engines find every article without anyone submitting it. `address`
 * is the help centre's on the host it was asked on, like "https://support.example.com/help".
 */
export function helpCentreRobots(address: string): Response {
  const sitemap = `${address}${helpCentrePaths.sitemap}`;
  return new Response(`User-agent: *\nAllow: /\n\nSitemap: ${sitemap}\n`, { headers: { "Content-Type": "text/plain; charset=utf-8" } });
}
