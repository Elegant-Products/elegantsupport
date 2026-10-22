import { inboundLocalPart, numberedLocalPart } from "../shared/inbound-address";
import type { Id, InboundEmailSetup, Workspace } from "../shared/types";
import type { Context, Hono } from "hono";
import type { AiModel } from "./ai/model";
import { ownKeyModel } from "./ai/own-key";
import type { StoredAiSettings } from "./domain/ai-settings";
import type { AppEnv } from "./env";

export { registerPermission, type PermissionDefinition } from "./auth/permissions";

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
  /**
   * The name before the @ for a new mailbox. `attempt` starts at 1 and goes up by one
   * each time the address it gave is already taken, until one is free.
   */
  localPart(workspace: Workspace, supportAddress: string, attempt: number): string;
}

/**
 * The open app: the install's own domain (INBOUND_EMAIL_DOMAIN in wrangler.jsonc), whose
 * Email Routing its owner points at this Worker. support@acme.com → support@<that domain>,
 * then support-2@, support-3@… when it's taken.
 */
const ownDomainPlan: InboundAddressPlan = {
  setup(env) {
    return { domain: env.INBOUND_EMAIL_DOMAIN, managed: false };
  },
  localPart(_workspace, supportAddress, attempt) {
    return numberedLocalPart(inboundLocalPart(supportAddress), attempt);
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

// ---------- Routes ----------

/** Who may call an extension's routes. */
export type RouteAccess = "public" | "member";

const extensionRoutes: { access: RouteAccess; routes: Hono<AppEnv> }[] = [];

/**
 * Adds a host's own API routes under /api, mounted after the open app's, so they can't
 * replace one. "public" routes are answered before anyone signs in (a sign-up page, a
 * payment provider's webhook); "member" routes sit behind the membership check, with
 * context.var.member set. Register before createWorker() is called.
 */
export function registerRoutes(access: RouteAccess, routes: Hono<AppEnv>): void {
  extensionRoutes.push({ access, routes });
}

export function getExtensionRoutes(access: RouteAccess): Hono<AppEnv>[] {
  const matching: Hono<AppEnv>[] = [];
  for (const entry of extensionRoutes) {
    if (entry.access === access) {
      matching.push(entry.routes);
    }
  }
  return matching;
}

// ---------- Member guards ----------

/**
 * Runs on every signed-in request, right after the membership check, with
 * context.var.member set. It refuses a request by throwing a RequestError, and lets it
 * through by returning. A host uses it to limit a workspace, like making it read-only.
 */
export type MemberGuard = (context: Context<AppEnv>) => Promise<void>;

const memberGuards: MemberGuard[] = [];

export function registerMemberGuard(guard: MemberGuard): void {
  memberGuards.push(guard);
}

export function getMemberGuards(): MemberGuard[] {
  return memberGuards;
}
