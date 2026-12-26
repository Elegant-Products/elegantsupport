import {
  AuthorizationError,
  CimdFetchError,
  OAuthAuthorizationServer,
  OAuthResourceServer,
  type OAuthHelpers,
  type OAuthResourceTokenValidation,
} from "@cloudflare/workers-oauth-provider";
import type { Id } from "../../shared/types";
import { findApiKeyMember } from "../auth/api-key-auth";
import { findMcpConnectionMembers } from "../auth/mcp-connection-auth";
import { openDb } from "../db/client";
import { API_KEY_START } from "../domain/api-keys";
import { appOrigin } from "../lib/app-url";
import type { SignedInMember } from "../env";
import { oauthStore } from "./oauth-store";
import { handleMcpRequest } from "./protocol";

/**
 * The MCP server at /mcp and its OAuth 2.1 sign-in, on the same Worker as the dashboard,
 * with Cloudflare's @cloudflare/workers-oauth-provider in its two roles:
 *
 * - The authorization server answers discovery, app registration (dynamic registration,
 *   and Client ID Metadata Documents, which claude.ai uses), the token endpoint and
 *   revocation. /oauth/authorize is ours: it checks the request and sends the browser to
 *   the dashboard's connect page (CONNECT_PAGE_PATH), where the agent signs in if they
 *   need to and clicks Allow (mcp/consent.ts).
 * - The resource server is /mcp. It publishes the protected-resource metadata, answers a
 *   request without a token with the 401 that points an app at the sign-in, checks the
 *   token, and hands the caller to the MCP handler (protocol.ts).
 *
 * A token is one of two things. An OAuth access token (15 minutes, refreshed by the app)
 * names its connection, whose workspaces are read on every call; an API key (es_live_…)
 * works here too, for headless agents, in its one workspace. Either way each call acts as
 * one agent, with that agent's role, in that agent's workspace: the dashboard's own rules.
 *
 * The issuer and the MCP address come from APP_URL, the dashboard's public address.
 */

export const MCP_PATH = "/mcp";

export const OAUTH_PATHS = {
  authorize: "/oauth/authorize",
  token: "/oauth/token",
  register: "/oauth/register",
};

/** The dashboard page /oauth/authorize sends the browser to (screens/connect/connect-page.tsx). */
export const CONNECT_PAGE_PATH = "/connect";

const ACCESS_TOKEN_TTL_SECONDS = 15 * 60;

/** The bindings the OAuth library reads: the app's own, plus its store (oauth-store.ts). */
export type OAuthEnv = Env & { OAUTH_KV: KVNamespace };

/** What a grant carries, encrypted in its tokens: the connection it is. */
export interface GrantProps {
  connectionId: Id;
}

/** What the MCP handler is handed: who is calling. */
export interface McpCaller {
  /** Who the caller may act as, one per workspace it reaches. Never empty. */
  members: SignedInMember[];
  /** The connected app's connection; null for an API key. */
  connectionId: Id | null;
}

export function withOAuthStore(env: Env): OAuthEnv {
  return { ...env, OAUTH_KV: oauthStore(openDb(env.DB)) };
}

/** The OAuth issuer: the install's public address (APP_URL's origin). */
export function issuerFor(env: Env): string {
  return appOrigin(env);
}

export function mcpServerUrl(env: Env): string {
  return `${issuerFor(env)}${MCP_PATH}`;
}

// ---------- Who is calling ----------

/** An API key: the caller is the agent who made it. */
async function validateApiKey(env: Env, resource: string, key: string): Promise<OAuthResourceTokenValidation<McpCaller> | null> {
  const member = await findApiKeyMember(openDb(env.DB), key, new Date());
  if (!member) {
    return null;
  }
  return { props: { members: [member], connectionId: null }, audience: resource };
}

/** An OAuth access token: the caller is the person whose connection it names, in the workspaces that connection still reaches. */
async function validateAccessToken(
  env: OAuthEnv,
  authorization: OAuthAuthorizationServer<OAuthEnv>,
  resource: string,
  token: string,
): Promise<OAuthResourceTokenValidation<McpCaller> | null> {
  const validated = await authorization.validateToken<GrantProps>(resource, token, env);
  if (!validated) {
    return null;
  }
  const { connectionId } = validated.props;
  const members = await findMcpConnectionMembers(openDb(env.DB), connectionId);
  if (members.length === 0) {
    return null;
  }
  return {
    props: { members, connectionId },
    audience: validated.audience,
    expiresAt: validated.expiresAt,
    scope: validated.scope,
    userId: validated.userId,
    clientId: validated.clientId,
  };
}

// ---------- The two servers ----------

interface OAuthServers {
  issuer: string;
  authorization: OAuthAuthorizationServer<OAuthEnv>;
  resource: OAuthResourceServer<OAuthEnv, McpCaller>;
}

function buildServers(issuer: string): OAuthServers {
  const resourceUrl = `${issuer}${MCP_PATH}`;
  const authorization = new OAuthAuthorizationServer<OAuthEnv>({
    issuer,
    resources: [resourceUrl],
    authorizeEndpoint: OAUTH_PATHS.authorize,
    tokenEndpoint: OAUTH_PATHS.token,
    clientRegistrationEndpoint: OAUTH_PATHS.register,
    clientIdMetadataDocumentEnabled: true,
    accessTokenTTL: ACCESS_TOKEN_TTL_SECONDS,
  });
  const resource = new OAuthResourceServer<OAuthEnv, McpCaller>({
    resourceMetadata: { resource: resourceUrl, authorization_servers: [issuer], resource_name: "Elegant Support" },
    validateToken: (env) => (resourceUrl, token) => {
      if (token.startsWith(API_KEY_START)) {
        return validateApiKey(env, resourceUrl, token);
      }
      return validateAccessToken(env, authorization, resourceUrl, token);
    },
    handler: {
      fetch: (request, env, context) => handleMcpRequest(request, env, context.props),
    },
  });
  return { issuer, authorization, resource };
}

let built: OAuthServers | null = null;

/** Built on first use, never at module load, and again only if APP_URL changes. */
function serversFor(env: Env): OAuthServers {
  const issuer = issuerFor(env);
  if (built === null || built.issuer !== issuer) {
    built = buildServers(issuer);
  }
  return built;
}

/** The library's helpers: read an app's request, consent, complete or revoke a grant. */
export function oauthHelpers(env: Env): OAuthHelpers {
  return serversFor(env).authorization.getOAuthApi(withOAuthStore(env));
}

// ---------- Routing ----------

/** /mcp, the OAuth endpoints, and the discovery documents. wrangler.jsonc sends these to the Worker first. */
export function isMcpOrOAuthPath(pathname: string): boolean {
  const isMcp = pathname === MCP_PATH || pathname.startsWith(`${MCP_PATH}/`);
  return isMcp || pathname.startsWith("/oauth/") || pathname.startsWith("/.well-known/");
}

function isResourcePath(pathname: string): boolean {
  const isMcp = pathname === MCP_PATH || pathname.startsWith(`${MCP_PATH}/`);
  return isMcp || pathname.startsWith("/.well-known/oauth-protected-resource");
}

/**
 * App registration needs no sign-in, so each IP address may register only so many apps
 * a minute: OAUTH_REGISTRATIONS (wrangler.jsonc), a rate limiter of its own, 10 a minute.
 */
async function registrationAllowed(env: Env, request: Request): Promise<boolean> {
  const ipAddress = request.headers.get("CF-Connecting-IP") ?? "unknown";
  const { success } = await env.OAUTH_REGISTRATIONS.limit({ key: ipAddress });
  return success;
}

function tooManyRegistrations(): Response {
  const body = { error: "temporarily_unavailable", error_description: "Too many app registrations from this address. Wait a minute and try again." };
  return Response.json(body, { status: 429, headers: { "Retry-After": "60" } });
}

/**
 * GET /oauth/authorize: checks the app and its redirect, then sends the browser to the
 * connect page with the app's own query. An error the app may receive goes back to it on
 * its redirect; any other is shown by the connect page, which reads the same request.
 */
async function startAuthorization(request: Request, env: Env): Promise<Response> {
  if (request.method !== "GET") {
    return new Response(null, { status: 405, headers: { Allow: "GET" } });
  }
  try {
    await oauthHelpers(env).parseAuthRequest(request);
  } catch (error) {
    if (error instanceof AuthorizationError && error.redirectTo) {
      return Response.redirect(error.redirectTo, 302);
    }
    if (!(error instanceof AuthorizationError) && !(error instanceof CimdFetchError)) {
      throw error;
    }
  }
  const query = new URL(request.url).search;
  return Response.redirect(`${issuerFor(env)}${CONNECT_PAGE_PATH}${query}`, 302);
}

export async function handleMcpOrOAuth(request: Request, env: Env, context: ExecutionContext): Promise<Response> {
  const servers = serversFor(env);
  const pathname = new URL(request.url).pathname;
  if (pathname === OAUTH_PATHS.authorize) {
    return startAuthorization(request, env);
  }
  if (pathname === OAUTH_PATHS.register && !(await registrationAllowed(env, request))) {
    return tooManyRegistrations();
  }
  if (isResourcePath(pathname)) {
    return servers.resource.fetch(request, withOAuthStore(env), context);
  }
  return servers.authorization.fetch(request, withOAuthStore(env), context);
}
