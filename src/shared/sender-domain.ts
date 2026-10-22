import type { Mailbox, SenderDomain } from "./types";

/** A mailbox can send once every DNS record of its domain is found: "verified"; until then, "pending". The Worker and the dashboard both decide it here. */
export function outboundStatusOf(domain: SenderDomain): Mailbox["outboundStatus"] {
  for (const record of domain.records) {
    if (!record.verified) {
      return "pending";
    }
  }
  return "verified";
}
