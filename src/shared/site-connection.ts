import { isWebsiteHostname } from "./widget";

/**
 * Connecting a WordPress site's chat widget (/connect-site). The plugin sends the browser
 * here with a return_url, the browser goes back to it with the answer, and the site is
 * that address's host: there is no separate field, so a page can't name one site and
 * return to another. The page and the Worker share these rules.
 */

/** Added to the return address after Allow: the widget's public key. */
export const WORKSPACE_KEY_PARAM = "workspace_key";
/** Added to the return address after Cancel. */
export const CANCELLED_PARAM = "cancelled";

/**
 * The site's hostname, like "www.example.com", or null when the address can't be
 * connected. http is fine: only the widget's public key travels back, and local test
 * sites use it. localhost and IP addresses aren't, as for the widget's allowed websites.
 */
export function siteHostnameOf(returnUrl: string): string | null {
  let url: URL;
  try {
    url = new URL(returnUrl);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    return null;
  }
  if (url.username !== "" || url.password !== "") {
    return null;
  }
  const hostname = url.hostname.toLowerCase();
  if (!isWebsiteHostname(hostname)) {
    return null;
  }
  return hostname;
}

/** "www.example.com" goes on the allowed list as "example.com", which covers both. */
export function allowedDomainFor(hostname: string): string {
  if (hostname.startsWith("www.")) {
    return hostname.slice("www.".length);
  }
  return hostname;
}

/** The plugin's return address with the answer added. */
export function withAnswer(returnUrl: string, name: string, value: string): string {
  const url = new URL(returnUrl);
  url.searchParams.set(name, value);
  return url.toString();
}
