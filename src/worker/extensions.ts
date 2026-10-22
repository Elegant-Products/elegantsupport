import { inboundLocalPart } from "../shared/inbound-address";
import type { Id, InboundEmailSetup, Workspace } from "../shared/types";
import type { AiModel } from "./ai/model";
import { ownKeyModel } from "./ai/own-key";
import type { StoredAiSettings } from "./domain/ai-settings";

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

// ---------- The AI teammate's model ----------

/**
 * Where the AI teammate's model comes from. `modelFor` runs before every call and
 * throws AiError("noKey") (ai/errors.ts) when the workspace has no way to call one.
 * The features, prompts, usage log and safety rules stay the same whoever provides it.
 */
export interface AiModelSource {
  modelFor(env: Env, workspaceId: Id, settings: StoredAiSettings): Promise<AiModel>;
}

/** The open app: the workspace's own OpenAI or Anthropic key from Settings → AI teammate. */
const ownKeySource: AiModelSource = { modelFor: ownKeyModel };

let aiModelSource: AiModelSource = ownKeySource;

/** For a host that supplies a managed model instead of the customer's key, like the cloud's managed AI. */
export function setAiModelSource(source: AiModelSource): void {
  aiModelSource = source;
}

export function getAiModelSource(): AiModelSource {
  return aiModelSource;
}
