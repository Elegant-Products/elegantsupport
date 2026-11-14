/**
 * A mailbox's inbound address: where its support address's email is forwarded
 * to. On a self-hosted install it is the support address's name on the
 * install's own inbound domain, like support@inbound.elegantproducts.ai. The
 * mock and the Worker both make it here.
 */

/** The support address's name, kept to letters, digits, dots, dashes and underscores. "Support Team@acme.com" → "supportteam". */
export function inboundLocalPart(supportAddress: string): string {
  const name = supportAddress.split("@")[0].toLowerCase();
  const kept = name.replace(/[^a-z0-9._-]/g, "");
  if (kept === "") {
    return "mailbox";
  }
  return kept;
}

/** The name for one try at a free address: the name itself first, then name-2, name-3… */
export function numberedLocalPart(name: string, attempt: number): string {
  if (attempt === 1) {
    return name;
  }
  return `${name}-${attempt}`;
}

/** The first of name@domain, name-2@domain, name-3@domain… that isn't taken. */
export function firstFreeAddress(localPart: string, domain: string, taken: Set<string>): string {
  let attempt = 1;
  let address = `${numberedLocalPart(localPart, attempt)}@${domain}`;
  while (taken.has(address)) {
    attempt += 1;
    address = `${numberedLocalPart(localPart, attempt)}@${domain}`;
  }
  return address;
}
