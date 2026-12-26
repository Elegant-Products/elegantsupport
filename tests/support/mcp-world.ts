import { env, exports } from "cloudflare:workers";
import { expect } from "vitest";
import type { Id, McpConsentDecision, McpConsentRequest } from "../../src/shared/types";
import { mcpConnections, mcpConnectionWorkspaces } from "../../src/worker/db/schema";
import { newId } from "../../src/worker/lib/ids";
import { oauthHelpers } from "../../src/worker/mcp/oauth";
import { callApi, db, jsonRequest, type TestAgent } from "./world";

/** The MCP server and its OAuth sign-in, driven the way Claude or Codex drives them. */

export const APP_ORIGIN = "https://helpdesk.example.com";
export const MCP_URL = `${APP_ORIGIN}/mcp`;
const REDIRECT_URI = "https://client.example.com/callback";

/** Calls the Worker outside /api: /mcp, /oauth/* and /.well-known/*. */
export function callWorker(path: string, init: RequestInit = {}): Promise<Response> {
  return exports.default.fetch(new Request(`${APP_ORIGIN}${path}`, { redirect: "manual", ...init }));
}

function base64url(bytes: Uint8Array): string {
  let text = "";
  for (const byte of bytes) {
    text += String.fromCharCode(byte);
  }
  return btoa(text).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

async function pkcePair(): Promise<{ verifier: string; challenge: string }> {
  const verifier = base64url(crypto.getRandomValues(new Uint8Array(32)));
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  return { verifier, challenge: base64url(new Uint8Array(digest)) };
}

/** Dynamic client registration, as an MCP client does on first contact. */
export async function registerApp(name = "Claude"): Promise<string> {
  const response = await callWorker("/oauth/register", {
    method: "POST",
    // Each registration from its own address, so the tests stay under OAUTH_REGISTRATIONS.
    headers: { "Content-Type": "application/json", "CF-Connecting-IP": newId("ip") },
    body: JSON.stringify({ client_name: name, redirect_uris: [REDIRECT_URI], token_endpoint_auth_method: "none" }),
  });
  expect(response.status).toBe(201);
  const client = (await response.json()) as { client_id: string };
  return client.client_id;
}

export interface StartedSignIn {
  clientId: string;
  verifier: string;
  /** The query /oauth/authorize passed on to the connect page. */
  connectQuery: string;
}

/** The app sends the browser to /oauth/authorize, which sends it on to the connect page. */
export async function startSignIn(clientId: string): Promise<StartedSignIn> {
  const { verifier, challenge } = await pkcePair();
  const query = new URLSearchParams({
    response_type: "code",
    client_id: clientId,
    redirect_uri: REDIRECT_URI,
    code_challenge: challenge,
    code_challenge_method: "S256",
    state: "state-123",
    resource: MCP_URL,
  });
  const response = await callWorker(`/oauth/authorize?${query}`);
  expect(response.status).toBe(302);
  const location = new URL(response.headers.get("Location") ?? "");
  expect(`${location.origin}${location.pathname}`).toBe(`${APP_ORIGIN}/connect`);
  return { clientId, verifier, connectQuery: location.search.slice(1) };
}

export interface ShownConsent {
  consent: McpConsentRequest;
  /** The session cookie and the cookie that binds the handle to this browser. */
  cookies: string;
}

/** The connect page asks what the app wants. */
export async function readConsent(sessionCookie: string, connectQuery: string): Promise<ShownConsent> {
  const response = await callApi(`/mcp/consent?request=${encodeURIComponent(connectQuery)}`, { headers: { Cookie: sessionCookie } });
  expect(response.status).toBe(200);
  const binding = response.headers.getSetCookie()[0].split(";")[0];
  return { consent: (await response.json()) as McpConsentRequest, cookies: `${sessionCookie}; ${binding}` };
}

/** The workspaces ticked when the connect page opens. */
export function tickedWorkspaces(consent: McpConsentRequest): Id[] {
  const ids: Id[] = [];
  for (const workspace of consent.workspaces) {
    if (workspace.selected) {
      ids.push(workspace.id);
    }
  }
  return ids;
}

/** Allow, with the workspaces the page ticked unless told otherwise, or Cancel. */
export async function decide(decision: "allow" | "deny", shown: ShownConsent, workspaceIds?: Id[]): Promise<Response> {
  const { handle } = shown.consent;
  if (decision === "deny") {
    return callApi("/mcp/consent/deny", jsonRequest("POST", { handle }, shown.cookies));
  }
  const body = { handle, workspaceIds: workspaceIds ?? tickedWorkspaces(shown.consent) };
  return callApi("/mcp/consent/allow", jsonRequest("POST", body, shown.cookies));
}

export interface AppTokens {
  access_token: string;
  refresh_token: string;
}

async function tokenRequest(body: Record<string, string>): Promise<Response> {
  return callWorker("/oauth/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ ...body, resource: MCP_URL }),
  });
}

/** The app trades the code it got on its redirect for tokens. */
export async function exchangeCode(started: StartedSignIn, redirectTo: string): Promise<AppTokens> {
  const code = new URL(redirectTo).searchParams.get("code") ?? "";
  const response = await tokenRequest({
    grant_type: "authorization_code",
    code,
    redirect_uri: REDIRECT_URI,
    client_id: started.clientId,
    code_verifier: started.verifier,
  });
  expect(response.status).toBe(200);
  return (await response.json()) as AppTokens;
}

export function refresh(clientId: string, refreshToken: string): Promise<Response> {
  return tokenRequest({ grant_type: "refresh_token", refresh_token: refreshToken, client_id: clientId });
}

export type ConnectedApp = AppTokens & { clientId: string };

/** The whole sign-in, for the agent the session cookie belongs to: the app's tokens. */
export async function connectApp(sessionCookie: string, name = "Claude", workspaceIds?: Id[]): Promise<ConnectedApp> {
  return connectAgain(sessionCookie, await registerApp(name), workspaceIds);
}

/** The sign-in of an app that registered before. */
export async function connectAgain(sessionCookie: string, clientId: string, workspaceIds?: Id[]): Promise<ConnectedApp> {
  const started = await startSignIn(clientId);
  const shown = await readConsent(sessionCookie, started.connectQuery);
  const allowed = await decide("allow", shown, workspaceIds);
  expect(allowed.status).toBe(200);
  const { redirectTo } = (await allowed.json()) as McpConsentDecision;
  return { ...(await exchangeCode(started, redirectTo)), clientId: started.clientId };
}

/**
 * A connection as it was made before an app could reach several workspaces, after
 * migration 0033: one workspace, and a grant stored under the agent's id.
 */
export async function connectAppTheOldWay(agent: TestAgent): Promise<ConnectedApp> {
  const started = await startSignIn(await registerApp());
  const connectionId = newId("mcp");
  const helpers = oauthHelpers(env);
  const { redirectTo } = await helpers.completeAuthorization({
    request: await helpers.parseAuthRequest(new Request(`${APP_ORIGIN}/oauth/authorize?${started.connectQuery}`)),
    userId: agent.agentId,
    metadata: { connectionId, workspaceId: agent.workspaceId },
    scope: [],
    props: { connectionId },
  });
  const connectedAt = new Date().toISOString();
  await db
    .insert(mcpConnections)
    .values({ id: connectionId, userId: agent.userId, grantOwnerId: agent.agentId, clientId: started.clientId, clientName: "Claude", connectedAt });
  await db.insert(mcpConnectionWorkspaces).values({ connectionId, workspaceId: agent.workspaceId, agentId: agent.agentId });
  return { ...(await exchangeCode(started, redirectTo)), clientId: started.clientId };
}

// ---------- Calling /mcp ----------

let nextId = 1;

/** One JSON-RPC call to /mcp with a bearer token (an OAuth access token or an API key), as a legacy-era client sends it. */
export function mcpCall(token: string, method: string, params: Record<string, unknown> = {}): Promise<Response> {
  nextId += 1;
  return callWorker("/mcp", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", "MCP-Protocol-Version": "2025-11-25" },
    body: JSON.stringify({ jsonrpc: "2.0", id: nextId, method, params }),
  });
}

export interface ToolAnswer {
  isError: boolean;
  text: string;
  value: Record<string, unknown> | null;
}

/** tools/call, read back as what the agent sees. */
export async function callTool(token: string, name: string, args: Record<string, unknown> = {}): Promise<ToolAnswer> {
  const response = await mcpCall(token, "tools/call", { name, arguments: args });
  expect(response.status).toBe(200);
  const body = (await response.json()) as { result: { content: { text: string }[]; isError?: boolean; structuredContent?: Record<string, unknown> } };
  return { isError: body.result.isError === true, text: body.result.content[0].text, value: body.result.structuredContent ?? null };
}

export async function toolNames(token: string): Promise<string[]> {
  const response = await mcpCall(token, "tools/list");
  const body = (await response.json()) as { result: { tools: { name: string }[] } };
  const names: string[] = [];
  for (const tool of body.result.tools) {
    names.push(tool.name);
  }
  return names;
}
