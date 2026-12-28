/**
 * Makes a customer's HTML email safe to show in a frame. Three layers, each enough
 * to stop a script on its own:
 * 1. The frame is sandboxed (ORIGINAL_EMAIL_SANDBOX): no scripts, no forms, and an
 *    origin of its own, so nothing in it can reach the dashboard or its session.
 * 2. A Content-Security-Policy comes before anything the sender wrote: only inline
 *    styles and the email's own images load. Images from the internet, which tell the
 *    sender when the email was opened, load only when the agent asks for them.
 * 3. Scripts, frames and links that aren't web, email or phone addresses are taken out.
 */

/** Lets a clicked link open a normal new tab, and nothing else. */
export const ORIGINAL_EMAIL_SANDBOX = "allow-popups allow-popups-to-escape-sandbox";

const REMOVED_ELEMENTS = "script, meta, base, link, iframe, frame, frameset, object, embed, svg, math";
const SAFE_LINK_PROTOCOLS = new Set(["http:", "https:", "mailto:", "tel:"]);

const REMOTE_IMAGE_ELEMENTS = ["img[src^='http' i]", "img[src^='//']", "img[srcset]", "[background^='http' i]", "[background^='//']"].join(", ");
const REMOTE_IMAGE_IN_STYLE = /url\(\s*(?:["']|&quot;)?\s*(?:https?:)?\/\//i;

/** Mail programs show an email on white in dark mode too; wide images shrink to the frame. */
const FRAME_STYLE = "body { margin: 16px; background: #fff; color: #222; font-family: sans-serif; font-size: 14px; } img { max-width: 100%; }";

export interface OriginalEmailDocument {
  /** For the frame's srcDoc. */
  html: string;
  /** Whether the email has images from the internet. */
  hasRemoteImages: boolean;
}

function isSafeLink(address: string): boolean {
  try {
    return SAFE_LINK_PROTOCOLS.has(new URL(address.trim()).protocol);
  } catch {
    // Not a whole address, so it leads nowhere outside the sender's own page.
    return false;
  }
}

function makeLinksSafe(email: Document): void {
  for (const link of email.querySelectorAll("a, area")) {
    if (!isSafeLink(link.getAttribute("href") ?? "")) {
      link.removeAttribute("href");
    }
    link.setAttribute("target", "_blank");
    link.setAttribute("rel", "noopener noreferrer");
  }
}

function contentSecurityPolicy(showRemoteImages: boolean): string {
  let imageSources = "data:";
  if (showRemoteImages) {
    imageSources = "data: https: http:";
  }
  return `default-src 'none'; style-src 'unsafe-inline'; img-src ${imageSources}`;
}

export function originalEmailDocument(html: string, showRemoteImages: boolean): OriginalEmailDocument {
  // A document made by DOMParser runs no scripts and loads nothing.
  const email = new DOMParser().parseFromString(html, "text/html");
  for (const element of email.querySelectorAll(REMOVED_ELEMENTS)) {
    element.remove();
  }
  makeLinksSafe(email);
  const cleaned = email.documentElement.outerHTML;
  const hasRemoteImages = email.querySelector(REMOTE_IMAGE_ELEMENTS) !== null || REMOTE_IMAGE_IN_STYLE.test(cleaned);
  const head = [
    "<!doctype html>",
    `<meta http-equiv="Content-Security-Policy" content="${contentSecurityPolicy(showRemoteImages)}">`,
    '<meta name="referrer" content="no-referrer">',
    `<style>${FRAME_STYLE}</style>`,
  ].join("");
  return { html: head + cleaned, hasRemoteImages };
}
