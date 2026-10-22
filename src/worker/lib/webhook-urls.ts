import { isValidWebhookUrl } from "../../shared/webhooks";

/**
 * Where webhooks may be sent: https only (shared/webhooks.ts), and never to this
 * machine or a private network, so an endpoint can't be used to reach what sits
 * behind the server (SSRF). Checked when an endpoint is saved and again before every
 * delivery.
 *
 * Host names are checked, not what they resolve to: a Worker's fetch leaves through
 * Cloudflare's network, which can't reach a deployer's private network, so a public
 * name that resolves to 10.0.0.1 gets nowhere. Redirects aren't followed either.
 */

const BLOCKED_NAME_ENDINGS = [".localhost", ".local", ".internal", ".home.arpa"];

function isBlockedName(hostname: string): boolean {
  if (hostname === "localhost") {
    return true;
  }
  for (const ending of BLOCKED_NAME_ENDINGS) {
    if (hostname.endsWith(ending)) {
      return true;
    }
  }
  return false;
}

/** "10.1.2.3" → [10, 1, 2, 3]; null for anything that isn't a dotted IPv4 address. */
function ipv4Parts(hostname: string): number[] | null {
  const pieces = hostname.split(".");
  if (pieces.length !== 4) {
    return null;
  }
  const parts: number[] = [];
  for (const piece of pieces) {
    if (!/^\d{1,3}$/.test(piece) || Number(piece) > 255) {
      return null;
    }
    parts.push(Number(piece));
  }
  return parts;
}

/** Loopback, private, link-local, carrier-grade NAT, "this network", multicast and reserved ranges. */
function isPrivateIpv4(parts: number[]): boolean {
  const [first, second] = parts;
  if (first === 0 || first === 10 || first === 127 || first >= 224) {
    return true;
  }
  if (first === 169 && second === 254) {
    return true;
  }
  if (first === 172 && second >= 16 && second <= 31) {
    return true;
  }
  if (first === 192 && second === 168) {
    return true;
  }
  if (first === 100 && second >= 64 && second <= 127) {
    return true;
  }
  return false;
}

/** Any address written as IPv6 ("[::1]", "[fd00::1]", "[::ffff:10.0.0.1]"). Endpoints use a host name or a public IPv4 address. */
function isIpv6Literal(hostname: string): boolean {
  return hostname.startsWith("[");
}

export function isAllowedWebhookUrl(value: string): boolean {
  if (!isValidWebhookUrl(value)) {
    return false;
  }
  const url = new URL(value.trim());
  const hostname = url.hostname.toLowerCase();
  if (url.username !== "" || url.password !== "") {
    return false;
  }
  if (isBlockedName(hostname) || isIpv6Literal(hostname)) {
    return false;
  }
  const parts = ipv4Parts(hostname);
  if (parts && isPrivateIpv4(parts)) {
    return false;
  }
  return true;
}
