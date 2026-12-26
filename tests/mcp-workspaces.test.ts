import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import type { ApiKey, McpConnection } from "../src/shared/types";
import { agents, tickets, workspaces } from "../src/worker/db/schema";
import { signedInAs } from "./support/inbox-world";
import {
  callTool,
  connectAgain,
  connectApp,
  connectAppTheOldWay,
  decide,
  mcpCall,
  readConsent,
  refresh,
  registerApp,
  startSignIn,
  tickedWorkspaces,
  toolNames,
} from "./support/mcp-world";
import { addTicket, addWorkspace, callApi, db, joinWorkspace, jsonRequest, PASSWORD, withCookie } from "./support/world";

/** An admin of one workspace who is also in a second one, signed in to the first. */
async function personInTwoWorkspaces(secondRole = "admin") {
  const { workspaceId: first, me, cookie } = await signedInAs("admin");
  const second = await addWorkspace("Second workspace");
  const meInSecond = await joinWorkspace(me, second, secondRole);
  return { first, second, me, meInSecond, cookie };
}

async function connectionsSeenBy(cookie: string): Promise<McpConnection[]> {
  return (await callApi("/mcp/connections", withCookie(cookie))).json();
}

function revoke(connectionId: string, cookie: string): Promise<Response> {
  return callApi(`/mcp/connections/${connectionId}`, { method: "DELETE", headers: { Cookie: cookie, "Sec-Fetch-Site": "same-origin" } });
}

async function toolInput(token: string, name: string): Promise<{ properties: Record<string, unknown>; required?: string[] }> {
  const body = (await (await mcpCall(token, "tools/list")).json()) as {
    result: { tools: { name: string; inputSchema: { properties: Record<string, unknown>; required?: string[] } }[] };
  };
  return body.result.tools.find((tool) => tool.name === name)!.inputSchema;
}

describe("Choosing workspaces on the connect page", () => {
  it("offers every open workspace the person is in, with only the current one ticked", async () => {
    const { first, second, me, cookie } = await personInTwoWorkspaces("agent");
    const closed = await addWorkspace("Closed");
    await joinWorkspace(me, closed);
    await db.update(workspaces).set({ closedAt: new Date().toISOString() }).where(eq(workspaces.id, closed));
    await addWorkspace("Someone else's");

    const started = await startSignIn(await registerApp());
    const { consent } = await readConsent(cookie, started.connectQuery);
    expect(consent.workspaces.map((workspace) => workspace.id).sort()).toEqual([first, second].sort());
    expect(tickedWorkspaces(consent)).toEqual([first]);
    expect(consent.workspaces.find((workspace) => workspace.id === second)!.role.id).toBe("agent");
  });

  it("ticks the workspaces the app already reaches", async () => {
    const { first, second, cookie } = await personInTwoWorkspaces();
    const { clientId } = await connectApp(cookie, "Claude", [second]);
    const { consent } = await readConsent(cookie, (await startSignIn(clientId)).connectQuery);
    expect(tickedWorkspaces(consent).sort()).toEqual([first, second].sort());
  });

  it("connects nothing when a chosen workspace isn't the person's, or none is chosen", async () => {
    const { first, cookie } = await personInTwoWorkspaces();
    const foreign = await addWorkspace("Someone else's");
    const shown = await readConsent(cookie, (await startSignIn(await registerApp())).connectQuery);
    expect((await decide("allow", shown, [first, foreign])).status).toBe(400);
    expect((await decide("allow", shown, [])).status).toBe(400);
    expect(await connectionsSeenBy(cookie)).toEqual([]);
  });
});

describe("Working in several workspaces", () => {
  it("reads and writes in the workspace each call names, and says which one answered", async () => {
    const { first, second, meInSecond, cookie } = await personInTwoWorkspaces();
    const firstTicket = await addTicket(first);
    const secondTicket = await addTicket(second);
    const { access_token: token } = await connectApp(cookie, "Claude", [first, second]);

    const listed = await callTool(token, "list_workspaces");
    expect((listed.value!.workspaces as { id: string }[]).map((workspace) => workspace.id).sort()).toEqual([first, second].sort());

    const inFirst = await callTool(token, "list_conversations", { workspaceId: first });
    expect(inFirst.value).toMatchObject({ fromWorkspace: { id: first }, total: 1, conversations: [{ id: firstTicket }] });
    const inSecond = await callTool(token, "list_conversations", { workspaceId: second });
    expect(inSecond.value).toMatchObject({ fromWorkspace: { id: second, name: "Second workspace" }, total: 1, conversations: [{ id: secondTicket }] });

    const note = await callTool(token, "add_message", { workspaceId: second, conversationId: secondTicket, kind: "note", body: "Checked." });
    expect(note.value).toMatchObject({ fromWorkspace: { id: second }, authorId: meInSecond.agentId });
    const wrongPlace = await callTool(token, "add_message", { workspaceId: first, conversationId: secondTicket, kind: "note", body: "Hi" });
    expect(wrongPlace.isError).toBe(true);
  });

  it("requires workspaceId, and changes nothing without one", async () => {
    const { first, second, cookie } = await personInTwoWorkspaces();
    const ticketId = await addTicket(first);
    const { access_token: token } = await connectApp(cookie, "Claude", [first, second]);

    expect((await toolInput(token, "update_conversation")).required).toEqual(["workspaceId", "conversationId"]);
    expect((await toolInput(token, "list_workspaces")).properties).toEqual({});

    const refused = await callTool(token, "update_conversation", { conversationId: ticketId, status: "closed" });
    expect(refused.isError).toBe(true);
    expect(refused.text).toContain(first);
    expect(refused.text).toContain(second);
    const [ticket] = await db.select().from(tickets).where(eq(tickets.id, ticketId));
    expect(ticket.status).toBe("open");
  });

  it("refuses a workspace the connection doesn't reach, even one of the person's own", async () => {
    const { first, second, cookie } = await personInTwoWorkspaces();
    const { access_token: token } = await connectApp(cookie, "Claude", [first]);

    expect((await toolInput(token, "list_conversations")).properties).not.toHaveProperty("workspaceId");
    expect((await callTool(token, "list_conversations")).value).not.toHaveProperty("fromWorkspace");
    expect((await callTool(token, "list_conversations", { workspaceId: first })).isError).toBe(false);

    const refused = await callTool(token, "list_conversations", { workspaceId: second });
    expect(refused.isError).toBe(true);
    expect(refused.text).not.toContain("Second workspace");
  });

  it("keeps an API key in its own workspace", async () => {
    const { first, second, cookie } = await personInTwoWorkspaces();
    const created = await callApi("/api-keys", jsonRequest("POST", { name: "Script" }, cookie));
    const { secret } = (await created.json()) as { apiKey: ApiKey; secret: string };
    expect((await callTool(secret, "list_workspaces")).value).toMatchObject({ workspaces: [{ id: first }] });
    expect((await callTool(secret, "list_conversations")).isError).toBe(false);
    expect((await callTool(secret, "list_conversations", { workspaceId: second })).isError).toBe(true);
  });

  it("applies the role of the workspace the call names", async () => {
    const { first, second, cookie } = await personInTwoWorkspaces("writers");
    const { access_token: token } = await connectApp(cookie, "Claude", [first, second]);
    expect(await toolNames(token)).toContain("list_conversations");
    expect((await callTool(token, "list_conversations", { workspaceId: first })).isError).toBe(false);
    expect(await callTool(token, "list_conversations", { workspaceId: second })).toMatchObject({
      isError: true,
      text: "Your role doesn't allow this. Ask an admin if you need it.",
    });
  });

  it("notes the last use only in the workspace that was used", async () => {
    const { first, second, meInSecond, cookie } = await personInTwoWorkspaces();
    const { access_token: token } = await connectApp(cookie, "Claude", [first, second]);
    await callTool(token, "list_conversations", { workspaceId: second });
    expect((await connectionsSeenBy(cookie))[0].lastUsedAt).toBeNull();

    // Signs in to the second workspace, the older membership being gone.
    await db.update(agents).set({ trashedAt: new Date().toISOString() }).where(eq(agents.workspaceId, first));
    const signedIn = await callApi("/auth/sign-in", jsonRequest("POST", { email: meInSecond.email, password: PASSWORD }));
    const secondCookie = signedIn.headers.getSetCookie()[0].split(";")[0];
    expect((await connectionsSeenBy(secondCookie))[0].lastUsedAt).not.toBeNull();
  });
});

describe("Losing a workspace", () => {
  it("revoking in one workspace keeps the other, and revoking the last ends the grant", async () => {
    const { first, second, me, cookie } = await personInTwoWorkspaces();
    const app = await connectApp(cookie, "Claude", [first, second]);
    const [connection] = await connectionsSeenBy(cookie);
    expect((await revoke(connection.id, cookie)).status).toBe(204);

    // One workspace left: workspaceId is no longer needed.
    expect((await callTool(app.access_token, "list_workspaces")).value).toMatchObject({ workspaces: [{ id: second }] });
    expect((await callTool(app.access_token, "list_conversations", { workspaceId: first })).isError).toBe(true);
    expect((await revoke(connection.id, cookie)).status).toBe(404);
    expect((await refresh(app.clientId, app.refresh_token)).status).toBe(200);

    const only = await connectAgain(cookie, app.clientId, [first]);
    const [last] = await connectionsSeenBy(cookie);
    expect(last.agentName).toBe(me.name);
    expect((await revoke(last.id, cookie)).status).toBe(204);
    expect((await mcpCall(only.access_token, "tools/list")).status).toBe(401);
    expect((await refresh(only.clientId, only.refresh_token)).status).toBe(400);
  });

  it("drops a workspace the person left, or that closed, and keeps the rest", async () => {
    const { first, second, me, meInSecond, cookie } = await personInTwoWorkspaces();
    const third = await addWorkspace("Third");
    await joinWorkspace(me, third);
    const { access_token: token } = await connectApp(cookie, "Claude", [first, second, third]);
    await db.update(agents).set({ trashedAt: new Date().toISOString() }).where(eq(agents.id, meInSecond.agentId));
    await db.update(workspaces).set({ closedAt: new Date().toISOString() }).where(eq(workspaces.id, third));

    expect((await callTool(token, "list_workspaces")).value).toEqual({ workspaces: [expect.objectContaining({ id: first })] });
    expect((await callTool(token, "list_conversations", { workspaceId: second })).isError).toBe(true);
    expect((await callTool(token, "list_conversations", { workspaceId: third })).isError).toBe(true);
  });

  it("connecting again replaces the earlier connection in every workspace", async () => {
    const { first, second, cookie } = await personInTwoWorkspaces();
    const before = await connectApp(cookie, "Claude", [first, second]);
    const after = await connectAgain(cookie, before.clientId, [second]);
    expect((await mcpCall(before.access_token, "tools/list")).status).toBe(401);
    expect((await callTool(after.access_token, "list_workspaces")).value).toMatchObject({ workspaces: [{ id: second }] });
    expect(await connectionsSeenBy(cookie)).toEqual([]);
  });
});

describe("Connections made before an app could reach several workspaces", () => {
  it("keep working without a workspaceId, and can be revoked", async () => {
    const { me, cookie } = await personInTwoWorkspaces();
    const app = await connectAppTheOldWay(me);
    expect((await callTool(app.access_token, "list_conversations")).isError).toBe(false);

    const [connection] = await connectionsSeenBy(cookie);
    expect((await revoke(connection.id, cookie)).status).toBe(204);
    expect((await refresh(app.clientId, app.refresh_token)).status).toBe(400);
  });

  it("are replaced, grant and all, when the app connects again", async () => {
    const { first, second, me, cookie } = await personInTwoWorkspaces();
    const before = await connectAppTheOldWay(me);
    await connectAgain(cookie, before.clientId, [first, second]);
    expect(await connectionsSeenBy(cookie)).toHaveLength(1);
    expect((await refresh(before.clientId, before.refresh_token)).status).toBe(400);
  });

  it("end with a password change, like new ones", async () => {
    const { first, second, me, cookie } = await personInTwoWorkspaces();
    const old = await connectAppTheOldWay(me);
    const recent = await connectApp(cookie, "Codex", [first, second]);
    const changed = await callApi("/me/password", jsonRequest("POST", { currentPassword: PASSWORD, newPassword: "another-horse-43" }, cookie));
    expect(changed.status).toBeLessThan(300);
    for (const app of [old, recent]) {
      expect((await mcpCall(app.access_token, "tools/list")).status).toBe(401);
      expect((await refresh(app.clientId, app.refresh_token)).status).toBe(400);
    }
  });
});
