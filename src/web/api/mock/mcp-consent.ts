import type { McpConsentDecision, McpConsentRequest } from "../../../shared/types";
import { ApiError } from "../client";
import { currentAgent, newId, notFound, store } from "./store";

/**
 * The connect page's server side, for the demo: an app's sign-in request read from the
 * query, Allow (which adds the app to Settings → API and MCP) and Cancel, with the same
 * rules the Worker's OAuth library applies: a handle works once, and an app must name
 * itself and where to return. /dev/account has links that open each state.
 */

interface PendingRequest {
  clientId: string;
  clientName: string;
  redirectUri: string;
  state: string;
}

const pendingByHandle = new Map<string, PendingRequest>();

/** Apps that publish who they are at an https address, by domain. */
const PUBLISHED_APPS: Record<string, string> = { "claude.ai": "Claude", "chatgpt.com": "ChatGPT" };

/** Apps that registered themselves, by client id: the demo's Codex on this computer. */
const REGISTERED_APPS: Record<string, string> = { "codex-cli": "Codex" };

const LOOPBACK_HOSTS = ["localhost", "127.0.0.1", "[::1]"];

function refused(reason: string): never {
  throw new ApiError(`The app's request isn't valid (${reason}). Start connecting again from the app.`, 400);
}

/** The redirect as a full address. The demo links return to this dashboard, so a path counts as this site. */
function redirectUrl(redirectUri: string): URL {
  try {
    return new URL(redirectUri, window.location.origin);
  } catch {
    return refused("its return address isn't valid");
  }
}

function publishedDomain(clientId: string): string | null {
  if (!clientId.startsWith("https://")) {
    return null;
  }
  return new URL(clientId).hostname;
}

/** The app's name: from its published domain, or from its registration. An app that is neither isn't known. */
function appName(clientId: string, domain: string | null): string {
  if (domain !== null) {
    return PUBLISHED_APPS[domain] ?? domain;
  }
  const registered = REGISTERED_APPS[clientId];
  if (!registered) {
    refused("this app isn't registered");
  }
  return registered;
}

export function getMcpConsent(request: string): McpConsentRequest {
  const query = new URLSearchParams(request);
  const clientId = query.get("client_id") ?? "";
  const redirectUri = query.get("redirect_uri") ?? "";
  if (clientId === "" || redirectUri === "") {
    refused("it doesn't say which app it is or where to return");
  }
  const redirect = redirectUrl(redirectUri);
  const clientDomain = publishedDomain(clientId);
  const clientName = appName(clientId, clientDomain);
  const role = store.roles.find((candidate) => candidate.id === currentAgent().roleId) ?? notFound("role");
  const handle = newId("consent");
  pendingByHandle.set(handle, { clientId, clientName, redirectUri: redirect.toString(), state: query.get("state") ?? "" });
  return {
    handle,
    clientName,
    clientDomain,
    redirectHost: redirect.hostname,
    redirectIsLoopback: LOOPBACK_HOSTS.includes(redirect.hostname),
    workspaces: [{ id: store.workspace.id, name: store.workspace.name, role, selected: true }],
  };
}

/** The request behind a handle, which works once. */
function takePending(handle: string): PendingRequest {
  const pending = pendingByHandle.get(handle);
  if (!pending) {
    refused("this page expired or was already used");
  }
  pendingByHandle.delete(handle);
  return pending;
}

function backToApp(pending: PendingRequest, values: Record<string, string>): McpConsentDecision {
  const redirect = new URL(pending.redirectUri);
  for (const [name, value] of Object.entries(values)) {
    redirect.searchParams.set(name, value);
  }
  if (pending.state !== "") {
    redirect.searchParams.set("state", pending.state);
  }
  return { redirectTo: redirect.toString() };
}

export function allowMcpConsent(handle: string): McpConsentDecision {
  const pending = takePending(handle);
  const agentName = currentAgent().name;
  const connection = { id: newId("mcp"), clientName: pending.clientName, agentName, connectedAt: new Date().toISOString(), lastUsedAt: null };
  // Connecting the same app again replaces its earlier connection, as on the server.
  const others = store.mcpConnections.filter((existing) => existing.clientName !== pending.clientName || existing.agentName !== agentName);
  store.mcpConnections = [connection, ...others];
  return backToApp(pending, { code: newId("code") });
}

export function denyMcpConsent(handle: string): McpConsentDecision {
  return backToApp(takePending(handle), { error: "access_denied" });
}
