/**
 * A mailbox's inbound address: where its support address's email is forwarded
 * to. On a self-hosted install it is the support address's name on the
 * install's own inbound domain, like support@inbound.lumenplugins.com. The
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

/** The first of name@domain, name-2@domain, name-3@domain… that isn't taken. */
export function firstFreeAddress(localPart: string, domain: string, taken: Set<string>): string {
  let address = `${localPart}@${domain}`;
  let number = 2;
  while (taken.has(address)) {
    address = `${localPart}-${number}@${domain}`;
    number += 1;
  }
  return address;
}
