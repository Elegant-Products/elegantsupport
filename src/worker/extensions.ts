import { HELP_CENTRE_ROUTE } from "../shared/help-centre";
import { inboundLocalPart, numberedLocalPart } from "../shared/inbound-address";
import type { Id, InboundEmailSetup, TrashKind, Workspace } from "../shared/types";
import type { Hono } from "hono";
import type { AiModel } from "./ai/model";
import { ownKeyModel } from "./ai/own-key";
import type { AiUsageRow } from "./ai/usage";
import type { Db, Statement } from "./db/client";
import type { StoredAiSettings } from "./domain/ai-settings";
import { findOldestWorkspace } from "./domain/help-centre-site";
import type { TrashedRecord, TrashKindRules } from "./domain/trash";
import type { JobHandler } from "./jobs/run-jobs";
import type { AppEnv, SignedInMember } from "./env";

export { isPermission, registerPermission, type PermissionDefinition } from "./auth/permissions";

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
 * throws an AiError (ai/errors.ts) when the workspace has no way to call one: "noKey",
 * or "hostLimitReached" with the host's own sentence when the host's allowance is used up.
 * The features, prompts, usage log and safety rules stay the same whoever provides it.
 */
export interface AiModelSource {
  /**
   * True when the host runs a model of its own for workspaces without a key, so the AI
   * teammate can be turned on without one. The open app's is false: a key is required. A
   * host can offer it only on some servers, like the cloud only once its own key is set.
   */
  hostProvidesModel(env: Env): boolean;
  modelFor(env: Env, workspaceId: Id, settings: StoredAiSettings): Promise<AiModel>;
  /**
   * Writes the host adds to the batch that logs a call's usage row (ai/usage.ts), like
   * queueing the job that bills it, so both land or neither does. The open app adds none.
   */
  usageStatements(db: Db, usage: AiUsageRow): Statement[];
}

/** The open app: the workspace's own OpenAI or Anthropic key from Settings → AI teammate. */
const ownKeySource: AiModelSource = {
  hostProvidesModel: () => false,
  modelFor: ownKeyModel,
  usageStatements: () => [],
};

let aiModelSource: AiModelSource = ownKeySource;

/** For a host that supplies a managed model instead of the customer's key, like the cloud's managed AI. */
export function setAiModelSource(source: AiModelSource): void {
  aiModelSource = source;
}

export function getAiModelSource(): AiModelSource {
  return aiModelSource;
}

// ---------- Outbound email policy ----------

/** A reply Postmark's webhook reported as undelivered: a hard bounce of some kind, or the customer marking it as spam. */
export type UndeliveredReason = "bounce" | "spamComplaint";

/**
 * Every workspace sends through the install's one Postmark server, so one workspace's spam
 * can hurt everyone's delivery. A host with workspaces it doesn't know, like the cloud's
 * free trials, can use this to:
 * - refuse email to people outside the team: replies, automatic replies and rating emails
 *   to customers (email/mailbox-sender.ts), and invites (domain/invites.ts);
 * - count what each workspace sends, and the replies that bounced or were reported as spam
 *   (domain/email-delivery.ts), so it can pause a workspace that sends badly;
 * - send a workspace's email on a Postmark message stream of its own (email/send.ts), so it
 *   can be paused at Postmark without touching anyone else's.
 * The open app's policy refuses nothing, counts nothing, and sends everything on "outbound".
 */
export interface OutboundEmailPolicy {
  /** Null when the workspace may send one more email now, or the sentence that says why it can't. */
  refusal(env: Env, db: Db, workspaceId: Id, now: Date): Promise<string | null>;
  /** Counts one email sent, or one invite queued. */
  recordSent(db: Db, workspaceId: Id, now: Date): Promise<void>;
  /** Counts one reply Postmark reported as undelivered. */
  recordUndelivered(env: Env, db: Db, workspaceId: Id, reason: UndeliveredReason, now: Date): Promise<void>;
  /** The Postmark message stream for the workspace's email, or null for the install's own (email/send.ts). */
  messageStream(env: Env, db: Db, workspaceId: Id): Promise<string | null>;
}

const sendEverything: OutboundEmailPolicy = {
  refusal: async () => null,
  recordSent: async () => {},
  recordUndelivered: async () => {},
  messageStream: async () => null,
};

let outboundEmailPolicy: OutboundEmailPolicy = sendEverything;

/** For a host that limits what workspaces send, like the cloud's rules for workspaces with no card. */
export function setOutboundEmailPolicy(policy: OutboundEmailPolicy): void {
  outboundEmailPolicy = policy;
}

export function getOutboundEmailPolicy(): OutboundEmailPolicy {
  return outboundEmailPolicy;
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

/** What a member guard is told about the request in front of it. */
export interface GuardedRequest {
  /**
   * True when the request may change something: an /api request other than GET, HEAD
   * or OPTIONS, or an MCP tool that isn't read-only. Reads are false, and so is starting
   * a data export (POST /api/exports), which only reads the workspace out.
   */
  isWrite: boolean;
  /** Where it was sent: the /api path, like "/api/tickets/tk_1", or "/mcp" for an MCP tool call. */
  path: string;
}

/**
 * Runs on every signed-in /api request, right after the membership check, and before
 * every MCP tool call, for the agent the session, API key or MCP connection acts as. It
 * refuses a request by throwing a RequestError, and lets it through by returning. A host
 * uses it to limit a workspace, like making it read-only.
 */
export type MemberGuard = (db: Db, member: SignedInMember, request: GuardedRequest) => Promise<void>;

const memberGuards: MemberGuard[] = [];

export function registerMemberGuard(guard: MemberGuard): void {
  memberGuards.push(guard);
}

export function getMemberGuards(): MemberGuard[] {
  return memberGuards;
}

// ---------- Trash kinds ----------

const hostTrashKinds = new Map<string, TrashKindRules<TrashedRecord>>();

/**
 * Lets a host's own kind of record go to Trash through the open app's Trash routes, like
 * the cloud's custom roles. Add the kind to TrashRecords (shared/types.ts) first. Moving,
 * restoring, deleting, listing and the 30-day purge then work as for the open app's kinds.
 */
export function registerTrashKind(kind: TrashKind, rules: TrashKindRules<TrashedRecord>): void {
  hostTrashKinds.set(kind, rules);
}

export function getHostTrashKind(kind: string): TrashKindRules<TrashedRecord> | null {
  return hostTrashKinds.get(kind) ?? null;
}

export function getHostTrashKinds(): TrashKindRules<TrashedRecord>[] {
  return [...hostTrashKinds.values()];
}

// ---------- Background jobs ----------

const hostJobHandlers: Record<string, JobHandler> = {};

/**
 * A host's own kind of background job, run by the open app's jobs runner (jobs/run-jobs.ts)
 * with the same claiming, retries and lease. Queue it with enqueueJob. A handler must be
 * safe to run twice. Give the kind a prefix of the host's own, like "cloud.", so it can't
 * take one of the open app's.
 */
export function registerJobHandler(kind: string, handler: JobHandler): void {
  hostJobHandlers[kind] = handler;
}

export function getHostJobHandlers(): Record<string, JobHandler> {
  return hostJobHandlers;
}

// ---------- First-run setup ----------

let firstRunSetupOpen = true;

/**
 * Turns off the open app's first-run setup (/api/install), for a host that creates its
 * workspaces another way, like the cloud's sign-up. An empty database then never offers
 * to create a workspace.
 */
export function closeFirstRunSetup(): void {
  firstRunSetupOpen = false;
}

export function isFirstRunSetupOpen(): boolean {
  return firstRunSetupOpen;
}

// ---------- Accounts without a workspace ----------

let accountsWithoutWorkspace = false;

/**
 * Lets someone with no workspace left sign in, for a host where people create their own
 * workspaces, like the cloud. Their session has no workspace until they create one.
 * Without this, signing in with no workspace is refused: a self-hosted install's people
 * only ever join its one workspace by invite.
 */
export function allowAccountsWithoutWorkspace(): void {
  accountsWithoutWorkspace = true;
}

export function areAccountsWithoutWorkspaceAllowed(): boolean {
  return accountsWithoutWorkspace;
}

// ---------- The help centre's address ----------

/** A help centre and where customers reach it. */
export interface HostedHelpCentre {
  workspace: Workspace;
  /** Like https://support.example.com/help, or https://help.example.com for a help centre with a host of its own. Every link on its pages starts here. */
  address: string;
}

/**
 * Which workspace's help centre answers at /help, and the address customers use for it. A
 * host whose addresses have no /help sends their requests on to createWorker() with it.
 * `appOrigin` is the address the install runs on, like https://support.example.com.
 */
export interface HelpCentreHosting {
  /** The help centre that answers this request, or null when none does. Every page waits for it, so it should read the database once. */
  helpCentreFor(db: Db, request: Request, appOrigin: string): Promise<HostedHelpCentre | null>;
  /** Where customers reach the workspace's help centre. */
  addressOf(db: Db, workspaceId: Id, appOrigin: string): Promise<string>;
}

function addressOnInstall(appOrigin: string): string {
  return `${appOrigin}${HELP_CENTRE_ROUTE}`;
}

/** The open app: one workspace per install, its help centre at /help on the install's own address. */
const ownAddressHosting: HelpCentreHosting = {
  helpCentreFor: async (db, _request, appOrigin) => {
    const workspace = await findOldestWorkspace(db);
    if (!workspace) {
      return null;
    }
    return { workspace, address: addressOnInstall(appOrigin) };
  },
  addressOf: async (_db, _workspaceId, appOrigin) => addressOnInstall(appOrigin),
};

let helpCentreHosting: HelpCentreHosting = ownAddressHosting;

/** For a host with many workspaces, like the cloud, whose help centres answer on their own custom domains. */
export function setHelpCentreHosting(hosting: HelpCentreHosting): void {
  helpCentreHosting = hosting;
}

export function getHelpCentreHosting(): HelpCentreHosting {
  return helpCentreHosting;
}
