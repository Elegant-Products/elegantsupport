import { AuthorizationError, CimdFetchError, type AuthRequest, type OAuthHelpers } from "@cloudflare/workers-oauth-provider";
import type { Id, McpConsentDecision, McpConsentRequest } from "../../shared/types";
import type { Db } from "../db/client";
import { chosenWorkspaces, listConsentWorkspaces, saveMcpConnection, type ConnectionGrant } from "../domain/mcp-connections";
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
 * person's role allows, and the role is read on every call. The person ticks which of
 * their workspaces it reaches. Grants are stored under the person's user id; those made
 * before an app could reach several workspaces, under their agent id.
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

export async function readConsent(env: Env, db: Db, member: SignedInMember, query: string): Promise<WithCookies<McpConsentRequest>> {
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
    workspaces: await listConsentWorkspaces(db, member, authRequest.clientId),
  };
  return { result: consent, headers: transaction.headers };
}

/**
 * Allow: the grant names a new connection, which is recorded with the ticked workspaces.
 * Allowing the same app again replaces its earlier connection and grant. The library
 * revokes an earlier grant stored under the same id; one stored under an agent id is ours to revoke.
 */
export async function allowConsent(
  env: Env,
  db: Db,
  member: SignedInMember,
  request: Request,
  handle: string,
  workspaceIds: Id[],
  now: Date,
): Promise<WithCookies<McpConsentDecision>> {
  const helpers = oauthHelpers(env);
  const userId = member.agent.userId;
  const workspaces = await chosenWorkspaces(db, userId, workspaceIds);
  const approved = await withConsentErrors(() => helpers.approveConsent(request, handle, { scope: [] }));
  const description = await withConsentErrors(() => helpers.describeConsent(approved.request));
  const connectionId = newId("mcp");
  const props: GrantProps = { connectionId };
  const { redirectTo } = await helpers.completeAuthorization({
    request: approved.request,
    userId,
    metadata: { connectionId },
    scope: [],
    props,
  });
  const connection = { id: connectionId, userId, clientId: approved.request.clientId, clientName: description.clientName, workspaces };
  const replaced = await saveMcpConnection(db, connection, now);
  for (const grant of replaced) {
    await revokeConnectionGrant(env, grant);
  }
  return { result: { redirectTo }, headers: approved.headers };
}

/** Cancel: the app hears access_denied on its redirect. */
export async function denyConsent(env: Env, request: Request, handle: string): Promise<WithCookies<McpConsentDecision>> {
  const denied = await withConsentErrors(() => oauthHelpers(env).denyConsent(request, handle));
  return { result: { redirectTo: denied.redirectTo }, headers: denied.headers };
}

/** Every grant stored under a person's user id, or under an agent id. */
async function grantsOf(env: Env, ownerId: Id) {
  const helpers = oauthHelpers(env);
  const grants = [];
  let cursor: string | undefined;
  do {
    const page = await helpers.listUserGrants(ownerId, { cursor });
    grants.push(...page.items);
    cursor = page.cursor;
  } while (cursor);
  return grants;
}

/**
 * Revokes the grant behind a connection whose row was just deleted, with its tokens.
 * The deleted row already refuses the app; this also stops it refreshing.
 */
export async function revokeConnectionGrant(env: Env, ended: ConnectionGrant): Promise<void> {
  for (const grant of await grantsOf(env, ended.ownerId)) {
    if (grant.metadata?.connectionId === ended.connectionId) {
      await oauthHelpers(env).revokeGrant(grant.id, ended.ownerId);
      return;
    }
  }
}

/** Revokes every grant stored under an id, with its tokens, after the connection rows were deleted. */
export async function revokeAllGrants(env: Env, ownerId: Id): Promise<void> {
  for (const grant of await grantsOf(env, ownerId)) {
    await oauthHelpers(env).revokeGrant(grant.id, ownerId);
  }
}
