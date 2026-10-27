import { AuthorizationError, CimdFetchError, type AuthRequest, type OAuthHelpers } from "@cloudflare/workers-oauth-provider";
import type { Id, McpConsentDecision, McpConsentRequest } from "../../shared/types";
import type { Db } from "../db/client";
import { saveMcpConnection } from "../domain/mcp-connections";
import type { SignedInMember } from "../env";
import { RequestError } from "../lib/errors";
import { newId } from "../lib/ids";
import { issuerFor, OAUTH_PATHS, oauthHelpers, type GrantProps } from "./oauth";

/**
 * The connect page's three calls, for a signed-in agent: what the app is asking for,
 * Allow, and Cancel. The library's consent helpers do the safe part: the app's request
 * is kept on the server between the page and the click, the page holds only a handle
 * that works once, and a cookie binds that handle to the browser that opened the page,
 * so another site can't click Allow for anyone.
 *
 * A grant carries no OAuth scopes: like an API key, a connected app may do what the
 * agent's role allows, and the role is read on every call.
 */

export interface WithCookies<Result> {
  result: Result;
  /** Set-Cookie (and no-store) to send with the answer. */
  headers: Headers;
}

/** The library's refusals, in the dashboard's words. Anything else is our fault and stays a 500. */
async function withConsentErrors<Result>(work: () => Promise<Result>): Promise<Result> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof AuthorizationError) {
      throw new RequestError(400, `The app's request isn't valid (${error.description}). Start connecting again from the app.`);
    }
    if (error instanceof CimdFetchError) {
      throw new RequestError(400, "We couldn't check which app this is. Start connecting again from the app.");
    }
    throw error;
  }
}

/** The app's authorize request, read again from the query the page was opened with. */
function readAuthRequest(helpers: OAuthHelpers, env: Env, query: string): Promise<AuthRequest> {
  const authorizeRequest = new Request(`${issuerFor(env)}${OAUTH_PATHS.authorize}?${query}`);
  return withConsentErrors(() => helpers.parseAuthRequest(authorizeRequest));
}

export async function readConsent(env: Env, member: SignedInMember, query: string): Promise<WithCookies<McpConsentRequest>> {
  const helpers = oauthHelpers(env);
  const authRequest = await readAuthRequest(helpers, env, query);
  const description = await withConsentErrors(() => helpers.describeConsent(authRequest));
  const transaction = await helpers.beginConsent(authRequest);
  const consent: McpConsentRequest = {
    handle: transaction.handle,
    clientName: description.clientName,
    clientDomain: description.clientDomain ?? null,
    redirectHost: description.redirectHost,
    redirectIsLoopback: description.redirectIsLoopback,
    workspaceName: member.workspace.name,
  };
  return { result: consent, headers: transaction.headers };
}

/**
 * Allow: the grant names a new connection, which is recorded for this agent and
 * workspace. Allowing the same app again replaces its earlier grant (the library's
 * default) and its earlier connection.
 */
export async function allowConsent(
  env: Env,
  db: Db,
  member: SignedInMember,
  request: Request,
  handle: string,
  now: Date,
): Promise<WithCookies<McpConsentDecision>> {
  const helpers = oauthHelpers(env);
  const approved = await withConsentErrors(() => helpers.approveConsent(request, handle, { scope: [] }));
  const description = await withConsentErrors(() => helpers.describeConsent(approved.request));
  const connectionId = newId("mcp");
  const props: GrantProps = { connectionId };
  const { redirectTo } = await helpers.completeAuthorization({
    request: approved.request,
    userId: member.agent.id,
    metadata: { connectionId, workspaceId: member.workspace.id },
    scope: [],
    props,
  });
  await saveMcpConnection(db, member, { id: connectionId, clientId: approved.request.clientId, clientName: description.clientName }, now);
  return { result: { redirectTo }, headers: approved.headers };
}

/** Cancel: the app hears access_denied on its redirect. */
export async function denyConsent(env: Env, request: Request, handle: string): Promise<WithCookies<McpConsentDecision>> {
  const denied = await withConsentErrors(() => oauthHelpers(env).denyConsent(request, handle));
  return { result: { redirectTo: denied.redirectTo }, headers: denied.headers };
}

/** Every grant an agent made. The agent's grants are their userId's in the store. */
async function grantsOf(env: Env, agentId: Id) {
  const helpers = oauthHelpers(env);
  const grants = [];
  let cursor: string | undefined;
  do {
    const page = await helpers.listUserGrants(agentId, { cursor });
    grants.push(...page.items);
    cursor = page.cursor;
  } while (cursor);
  return grants;
}

/**
 * Revokes the grant behind a connection whose row was just deleted, with its tokens.
 * The deleted row already refuses the app; this also stops it refreshing.
 */
export async function revokeConnectionGrant(env: Env, agentId: Id, connectionId: Id): Promise<void> {
  for (const grant of await grantsOf(env, agentId)) {
    if (grant.metadata?.connectionId === connectionId) {
      await oauthHelpers(env).revokeGrant(grant.id, agentId);
      return;
    }
  }
}

/** Revokes every grant an agent made, with its tokens, after their connection rows were deleted. */
export async function revokeAllGrants(env: Env, agentId: Id): Promise<void> {
  for (const grant of await grantsOf(env, agentId)) {
    await oauthHelpers(env).revokeGrant(grant.id, agentId);
  }
}
