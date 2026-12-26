import { helpCentrePaths } from "../../shared/help-centre";
import { listSitemapPages, type PublicHelpCentre } from "../domain/help-centre-site";

/**
 * /sitemap.xml: every page search engines should list. It is built from the help
 * centre on each request, so a published, renamed or removed article is in it, or
 * out of it, straight away.
 */

function sitemapEntry(address: string, updatedAt: string | null): string {
  if (updatedAt === null) {
    return `<url><loc>${address}</loc></url>`;
  }
  return `<url><loc>${address}</loc><lastmod>${updatedAt}</lastmod></url>`;
}

/** `address` is the help centre's own, as in its canonical links. Slugs are only letters, digits and dashes, so nothing needs escaping. */
export function buildSitemap(help: PublicHelpCentre, address: string): string {
  const pages = listSitemapPages(help);
  const entries = [sitemapEntry(`${address}${helpCentrePaths.home}`, pages.updatedAt)];
  for (const collection of pages.collections) {
    entries.push(sitemapEntry(`${address}${helpCentrePaths.collection(collection.slug)}`, collection.updatedAt));
  }
  for (const article of pages.articles) {
    entries.push(sitemapEntry(`${address}${helpCentrePaths.article(article.slug)}`, article.updatedAt));
  }
  return ['<?xml version="1.0" encoding="UTF-8"?>', '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">', ...entries, "</urlset>", ""].join("\n");
}
