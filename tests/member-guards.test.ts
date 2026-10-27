import { describe, expect, it } from "vitest";
import type { ApiKey, Id } from "../src/shared/types";
import { registerMemberGuard, type GuardedRequest } from "../src/worker/extensions";
import { RequestError } from "../src/worker/lib/errors";
import { workspaceWithAdmin } from "./support/automation-world";
import { callTool, mcpCall } from "./support/mcp-world";
import { addTicket, callApi, jsonRequest, withCookie } from "./support/world";

// A guard like the cloud's read-only one: it refuses writes for the workspaces in
// `readOnly`, and notes every request it sees. Other workspaces aren't affected.
const readOnly = new Set<Id>();
const seen: GuardedRequest[] = [];

registerMemberGuard(async (_db, member, request) => {
  if (!readOnly.has(member.workspace.id)) {
    return;
  }
  seen.push(request);
  if (request.isWrite) {
    throw new RequestError(402, "This workspace is read-only.");
  }
});

async function readOnlyWorkspaceWithKey() {
  const { workspaceId, adminCookie } = await workspaceWithAdmin();
  const created = await callApi("/api-keys", jsonRequest("POST", { name: "Agent" }, adminCookie));
  const { secret } = (await created.json()) as { apiKey: ApiKey; secret: string };
  readOnly.add(workspaceId);
  return { workspaceId, adminCookie, secret };
}

describe("member guards", () => {
  it("see every /api request as a read or a write, with its path", async () => {
    const { workspaceId, adminCookie } = await readOnlyWorkspaceWithKey();
    const ticketId = await addTicket(workspaceId);

    expect((await callApi("/tickets?view=all", withCookie(adminCookie))).status).toBe(200);
    const write = await callApi(`/tickets/${ticketId}`, jsonRequest("PATCH", { status: "closed" }, adminCookie));
    expect(write.status).toBe(402);
    expect(seen).toContainEqual({ isWrite: false, path: "/api/tickets" });
    expect(seen).toContainEqual({ isWrite: true, path: `/api/tickets/${ticketId}` });
  });

  it("see starting a data export as a read, so a read-only workspace can still leave with its data", async () => {
    const { adminCookie } = await readOnlyWorkspaceWithKey();
    const started = await callApi("/exports", jsonRequest("POST", {}, adminCookie));
    expect(started.status).toBe(201);
    expect(seen).toContainEqual({ isWrite: false, path: "/api/exports" });
  });

  it("run before MCP tool calls: a read-only tool is a read, any other a write", async () => {
    const { workspaceId, secret } = await readOnlyWorkspaceWithKey();
    const ticketId = await addTicket(workspaceId, { subject: "Refund for order 88" });

    const listed = await callTool(secret, "list_conversations", { view: "all" });
    expect(listed.isError).toBe(false);
    expect(seen).toContainEqual({ isWrite: false, path: "/mcp" });

    const note = await callTool(secret, "add_message", { conversationId: ticketId, kind: "note", body: "Checked the order." });
    expect(note).toMatchObject({ isError: true, text: "This workspace is read-only." });
    expect(seen).toContainEqual({ isWrite: true, path: "/mcp" });

    // Listing the tools isn't a tool call: the agent still sees what it could do once paid.
    expect((await mcpCall(secret, "tools/list")).status).toBe(200);
  });
});
