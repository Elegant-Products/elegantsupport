import { inboundLocalPart } from "../shared/inbound-address";
import type { InboundEmailSetup, Workspace } from "../shared/types";

/**
 * The Worker's extension points, imported as "elegantsupport/worker/extensions".
 * The open app registers its own behaviour here; a host such as the cloud edition
 * replaces it at module load, before any request, without touching app code.
 */

// ---------- Inbound email addresses ----------

/** Where new mailboxes' inbound addresses go, and whether anyone has to set up the domain. */
export interface InboundAddressPlan {
  /** What the Mailboxes page shows: the inbound domain, and whether its Email Routing is already managed. */
  setup(env: Env): InboundEmailSetup;
  /** The name before the @ for a new mailbox. A number is added when the address is taken. */
  localPart(workspace: Workspace, supportAddress: string): string;
}

/**
 * The open app: the install's own domain (INBOUND_EMAIL_DOMAIN in wrangler.jsonc), whose
 * Email Routing its owner points at this Worker. support@acme.com → support@<that domain>.
 */
const ownDomainPlan: InboundAddressPlan = {
  setup(env) {
    return { domain: env.INBOUND_EMAIL_DOMAIN, managed: false };
  },
  localPart(_workspace, supportAddress) {
    return inboundLocalPart(supportAddress);
  },
};

let inboundAddressPlan: InboundAddressPlan = ownDomainPlan;

/** For a host that runs the inbound domain itself, like the cloud's managed inbound.elegantsupport.ai. */
export function setInboundAddressPlan(plan: InboundAddressPlan): void {
  inboundAddressPlan = plan;
}

export function getInboundAddressPlan(): InboundAddressPlan {
  return inboundAddressPlan;
}
