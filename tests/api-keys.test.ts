import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import type { ApiKey, AutomationRule, TicketSummary } from "../src/shared/types";
import { hashToken } from "../src/worker/auth/tokens";
import { agents, apiKeys } from "../src/worker/db/schema";
import { workspaceWithAdmin } from "./support/automation-world";
import { addTicket, callApi, db, jsonRequest, withCookie } from "./support/world";
import type { ListPage } from "../src/shared/pages";

async function createKey(cookie: string, name = "Zapier"): Promise<{ apiKey: ApiKey; secret: string }> {
  const response = await callApi("/api-keys", jsonRequest("POST", { name }, cookie));
  expect(response.status).toBe(200);
  return (await response.json()) as { apiKey: ApiKey; secret: string };
}

function withKey(secret: string, init: RequestInit = {}): RequestInit {
  const headers = new Headers(init.headers);
  headers.set("Authorization", `Bearer ${secret}`);
  return { ...init, headers };
}

describe("API keys", () => {
  it("are shown once, kept as a hash, and listed by their prefix", async () => {
    const { adminCookie } = await workspaceWithAdmin();
    const { apiKey, secret } = await createKey(adminCookie, "  Zapier  ");
    expect(secret).toMatch(/^es_live_[0-9a-f]{32}$/);
    expect(apiKey).toMatchObject({ name: "Zapier", prefix: secret.slice(0, 12), lastUsedAt: null });
    const row = await db.query.apiKeys.findFirst({ where: eq(apiKeys.id, apiKey.id) });
    expect(row?.secretHash).toBe(await hashToken(secret));
    const listed = await (await callApi("/api-keys", withCookie(adminCookie))).json();
    expect(listed).toEqual([apiKey]);
    expect(JSON.stringify(listed)).not.toContain(secret);
  });

  it("need a name, Manage settings, and a signed-in session", async () => {
    const { adminCookie, agentCookie } = await workspaceWithAdmin();
    expect((await callApi("/api-keys", jsonRequest("POST", { name: " " }, adminCookie))).status).toBe(422);
    expect((await callApi("/api-keys", jsonRequest("POST", { name: "Mine" }, agentCookie))).status).toBe(403);
    const { secret } = await createKey(adminCookie);
    expect((await callApi("/api-keys", withKey(secret))).status).toBe(403);
    expect((await callApi("/api-keys", withKey(secret, jsonRequest("POST", { name: "Spare" })))).status).toBe(403);
  });

  it("call the same routes as the dashboard, as the agent who made them, and note when they were used", async () => {
    const { workspaceId, adminCookie } = await workspaceWithAdmin();
    const ticketId = await addTicket(workspaceId);
    const { apiKey, secret } = await createKey(adminCookie);

    const list = await callApi("/tickets?view=all", withKey(secret));
    expect(list.status).toBe(200);
    expect(((await list.json()) as ListPage<TicketSummary>).items.map((ticket) => ticket.id)).toEqual([ticketId]);
    const changed = await callApi(`/tickets/${ticketId}`, withKey(secret, jsonRequest("PATCH", { priority: "urgent" })));
    expect(changed.status).toBe(200);
    const rule = await callApi(
      "/automation-rules",
      withKey(
        secret,
        jsonRequest("POST", {
          name: "By key",
          enabled: true,
          trigger: "conversation_created",
          conditions: [],
          actions: [{ kind: "setPriority", priority: "low" }],
        }),
      ),
    );
    expect(((await rule.json()) as AutomationRule).name).toBe("By key");

    // A request with no body, the way a script sends it: no Origin or Sec-Fetch-Site header.
    const trashed = await callApi(`/trash/conversation/${ticketId}`, withKey(secret, { method: "PUT" }));
    expect(trashed.status).toBe(204);

    const row = await db.query.apiKeys.findFirst({ where: eq(apiKeys.id, apiKey.id) });
    expect(row?.lastUsedAt).not.toBeNull();
  });

  it("have only their agent's permissions", async () => {
    const { adminCookie } = await workspaceWithAdmin();
    const { apiKey, secret } = await createKey(adminCookie);
    // The admin who made the key becomes an Agent, so the key can no longer change settings.
    const row = await db.query.apiKeys.findFirst({ where: eq(apiKeys.id, apiKey.id) });
    await db.update(agents).set({ roleId: "agent" }).where(eq(agents.id, row!.agentId));
    const response = await callApi("/settings/auto-close", withKey(secret, jsonRequest("PUT", { enabled: true, days: 5 })));
    expect(response.status).toBe(403);
    expect((await callApi("/tickets?view=all", withKey(secret))).status).toBe(200);
  });

  it("stop working when revoked, or when their agent leaves", async () => {
    const { adminCookie } = await workspaceWithAdmin();
    const revoked = await createKey(adminCookie, "Old");
    expect(
      (await callApi(`/api-keys/${revoked.apiKey.id}`, { method: "DELETE", headers: { Cookie: adminCookie, "Sec-Fetch-Site": "same-origin" } })).status,
    ).toBe(204);
    expect((await callApi("/tickets?view=all", withKey(revoked.secret))).status).toBe(401);

    const kept = await createKey(adminCookie, "Kept");
    const row = await db.query.apiKeys.findFirst({ where: eq(apiKeys.id, kept.apiKey.id) });
    await db.update(agents).set({ trashedAt: new Date().toISOString() }).where(eq(agents.id, row!.agentId));
    expect((await callApi("/tickets?view=all", withKey(kept.secret))).status).toBe(401);
    expect((await callApi("/tickets?view=all", withKey("es_live_not-a-real-key"))).status).toBe(401);
  });

  it("can't read the unread numbers, which cover every workspace the person belongs to", async () => {
    const { adminCookie } = await workspaceWithAdmin();
    const { secret } = await createKey(adminCookie);
    expect((await callApi("/inbox/unread-by-workspace", withKey(secret))).status).toBe(403);
  });

  it("only reach their own workspace", async () => {
    const mine = await workspaceWithAdmin();
    const theirs = await workspaceWithAdmin();
    const theirTicket = await addTicket(theirs.workspaceId);
    const theirKey = await createKey(theirs.adminCookie);
    const { secret } = await createKey(mine.adminCookie);

    expect((await callApi(`/tickets/${theirTicket}`, withKey(secret))).status).toBe(404);
    expect(await (await callApi("/tickets?view=all", withKey(secret))).json()).toEqual({ items: [], total: 0 });
    expect(await (await callApi("/api-keys", withCookie(mine.adminCookie))).json()).toHaveLength(1);
    const revokeTheirs = await callApi(`/api-keys/${theirKey.apiKey.id}`, {
      method: "DELETE",
      headers: { Cookie: mine.adminCookie, "Sec-Fetch-Site": "same-origin" },
    });
    expect(revokeTheirs.status).toBe(404);
  });
});
