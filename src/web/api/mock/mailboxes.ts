import { firstFreeAddress, inboundLocalPart } from "../../../shared/inbound-address";
import type { Id, InboundEmailSetup, Mailbox, SenderDomain } from "../../../shared/types";
import { ApiError } from "../client";
import * as data from "./fixtures";
import { newId, notFound, store } from "./store";

/**
 * Mailboxes as a self-hosted install has them: inbound addresses on the install's
 * own domain (shared/inbound-address.ts, the Worker's rule), and each support
 * address's domain at the email provider, with the DNS records it needs.
 */

/** Sending is set up per domain, as at Postmark: the demo's own domain is already verified. */
const verifiedDomains = new Set(["lumenplugins.com"]);

function domainOf(address: string): string {
  return address.split("@")[1].toLowerCase();
}

export function inboundEmailSetup(): InboundEmailSetup {
  return { domain: data.inboundEmailDomain, managed: false };
}

function takenAddresses(): Set<string> {
  const taken = new Set<string>();
  for (const mailbox of store.mailboxes) {
    taken.add(mailbox.forwardingAddress);
  }
  return taken;
}

export function createMailbox(input: { name: string; supportAddress: string }): Mailbox {
  const supportAddress = input.supportAddress.trim();
  const existing = store.mailboxes.find((mailbox) => mailbox.supportAddress.toLowerCase() === supportAddress.toLowerCase());
  if (existing) {
    throw new ApiError(`The ${existing.name} mailbox already uses ${supportAddress}.`, 409);
  }
  const mailbox: Mailbox = {
    id: newId("mb"),
    name: input.name.trim(),
    supportAddress,
    forwardingAddress: firstFreeAddress(inboundLocalPart(supportAddress), data.inboundEmailDomain, takenAddresses()),
    forwardingVerified: false,
    // The domain is added at the email provider straight away; a new domain's records aren't in DNS yet.
    outboundStatus: verifiedDomains.has(domainOf(supportAddress)) ? "verified" : "pending",
  };
  store.mailboxes = [...store.mailboxes, mailbox];
  return mailbox;
}

function findMailbox(mailboxId: Id): Mailbox {
  return store.mailboxes.find((mailbox) => mailbox.id === mailboxId) ?? notFound("mailbox");
}

/** The records Postmark asks for, with the support address's own domain in them. */
export function senderDomain(mailboxId: Id): SenderDomain {
  const mailbox = findMailbox(mailboxId);
  const domain = domainOf(mailbox.supportAddress);
  const verified = verifiedDomains.has(domain);
  return {
    domain,
    records: [
      {
        purpose: "dkim",
        type: "TXT",
        host: `20260412pm._domainkey.${domain}`,
        value:
          "k=rsa;p=MIGfMA0GCSqGSIb3DQEBAQUAA4GNADCBiQKBgQC3bWj8vkL2dQh5mWJ1x0tV9cR4nPz6sYk2a7fXqL0eT1uGm3oBd8Hc5Zr9wKv4yNp6QsJ2iFtA0lD7xUeR3bMoC1gS8hVk5nZy4Wq9TjPaE2rLc6uIdOf0BvXs7mKiHt3QgYw1NjR5pDl8eSa4FzU2oCbGhIDAQAB",
        verified,
      },
      { purpose: "returnPath", type: "CNAME", host: `pm-bounces.${domain}`, value: "pm.mtasv.net", verified },
    ],
  };
}

/** The demo pretends the records were added, so checking finds them, for every mailbox on the domain. */
export function verifySenderDomain(mailboxId: Id): SenderDomain {
  const domain = domainOf(findMailbox(mailboxId).supportAddress);
  verifiedDomains.add(domain);
  for (const mailbox of store.mailboxes) {
    if (domainOf(mailbox.supportAddress) === domain) {
      mailbox.outboundStatus = "verified";
    }
  }
  return senderDomain(mailboxId);
}
