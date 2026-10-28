/** Email addresses: display names, and the "+tag" a reply address carries. */

/** "Sara Malik" <support@acme.com>, with the name quoted so commas and quotes in it can't break the header. */
export function formatAddress(name: string, address: string): string {
  const cleanName = name.replace(/[\r\n]/g, " ").trim();
  if (cleanName === "") {
    return address;
  }
  const quoted = cleanName.replaceAll("\\", "\\\\").replaceAll('"', '\\"');
  return `"${quoted}" <${address}>`;
}

/** The address alone from a header like `Elegant Support <no-reply@example.com>`; a bare address as it is. */
export function addressPart(header: string): string {
  const open = header.lastIndexOf("<");
  const close = header.lastIndexOf(">");
  if (open === -1 || close < open) {
    return header.trim();
  }
  return header.slice(open + 1, close).trim();
}

export function domainOf(address: string): string {
  return address.slice(address.lastIndexOf("@") + 1).toLowerCase();
}

/** name+tag@domain → name@domain and the tag; the address is lower-cased. The tag is null when there is none. */
export function splitPlusAddress(address: string): { address: string; tag: string | null } {
  const lower = address.trim().toLowerCase();
  const at = lower.lastIndexOf("@");
  if (at === -1) {
    return { address: lower, tag: null };
  }
  const localPart = lower.slice(0, at);
  const plus = localPart.indexOf("+");
  if (plus === -1) {
    return { address: lower, tag: null };
  }
  return { address: `${localPart.slice(0, plus)}${lower.slice(at)}`, tag: localPart.slice(plus + 1) };
}

/** name@domain + tag → name+tag@domain. */
export function withPlusTag(address: string, tag: string): string {
  const at = address.lastIndexOf("@");
  return `${address.slice(0, at)}+${tag}${address.slice(at)}`;
}
