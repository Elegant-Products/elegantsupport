import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import type { ApiKey, Id, SiteConnectionDecision, SiteConnectionRequest } from "../src/shared/types";
import { workspaces } from "../src/worker/db/schema";
import { readWidgetSettings } from "../src/worker/domain/widget-settings";
import { registerMemberGuard } from "../src/worker/extensions";
import { RequestError } from "../src/worker/lib/errors";
import { signedInAs } from "./support/inbox-world";
import { addWorkspace, callApi, db, joinWorkspace, jsonRequest, withCookie } from "./support/world";

/** /connect-site: the WordPress plugin asks to show a workspace's chat widget on its site. */

const RETURN_URL = "https://www.lumenplugins.com/wp-admin/admin-post.php?action=elegantsupport_connected&_wpnonce=abc123";

// Like the cloud's read-only guard, for the workspaces in the set.
const readOnly = new Set<Id>();
registerMemberGuard(async (_db, member, request) => {
  if (request.isWrite && readOnly.has(member.workspace.id) && !request.path.startsWith("/api/site-connection")) {
    throw new RequestError(402, "This workspace is read-only.");
  }
});

function read(cookie: string, returnUrl = RETURN_URL): Promise<Response> {
  return callApi(`/site-connection?returnUrl=${encodeURIComponent(returnUrl)}`, withCookie(cookie));
}

function allow(cookie: string, workspaceId: Id, returnUrl = RETURN_URL): Promise<Response> {
  return callApi("/site-connection/allow", jsonRequest("POST", { returnUrl, workspaceId }, cookie));
}

async function allowedWebsites(workspaceId: Id): Promise<string[]> {
  return (await readWidgetSettings(db, workspaceId, new Date())).allowedDomains;
}

describe("The connect page", () => {
  it("names the site it returns to, and offers only workspaces whose settings the person manages", async () => {
    const { workspaceId: first, me, cookie } = await signedInAs("admin");
    const second = await addWorkspace("Second");
    await joinWorkspace(me, second, "admin");
    const asAgent = await addWorkspace("Only an agent here");
    await joinWorkspace(me, asAgent, "agent");
    const closed = await addWorkspace("Closed");
    await joinWorkspace(me, closed, "admin");
    await db.update(workspaces).set({ closedAt: new Date().toISOString() }).where(eq(workspaces.id, closed));

    const connection = (await (await read(cookie)).json()) as SiteConnectionRequest;
    expect(connection.site).toBe("www.lumenplugins.com");
    expect(connection.workspaces.map((workspace) => [workspace.id, workspace.isCurrent]).sort()).toEqual(
      [
        [first, true],
        [second, false],
      ].sort(),
    );
  });

  it("refuses an address that can't show the widget, or isn't a web address", async () => {
    const { workspaceId, cookie } = await signedInAs("admin");
    const refused = [
      "javascript:alert(1)",
      "ftp://example.com/",
      "http://localhost/wp-admin/",
      "https://192.168.1.20/wp-admin/",
      "https://someone:secret@example.com/",
      "/wp-admin/admin-post.php",
    ];
    for (const returnUrl of refused) {
      expect((await read(cookie, returnUrl)).status, returnUrl).toBe(400);
      expect((await allow(cookie, workspaceId, returnUrl)).status, returnUrl).toBe(400);
    }
    expect(await allowedWebsites(workspaceId)).toEqual([]);
  });
});

describe("Allow", () => {
  it("adds the site to the chosen workspace only, once, and returns with the widget's key", async () => {
    const { workspaceId: first, me, cookie } = await signedInAs("admin");
    const second = await addWorkspace("Second");
    await joinWorkspace(me, second, "admin");

    const response = await allow(cookie, second);
    expect(response.status).toBe(200);
    const back = new URL(((await response.json()) as SiteConnectionDecision).redirectTo);
    expect(back.origin + back.pathname).toBe("https://www.lumenplugins.com/wp-admin/admin-post.php");
    expect(back.searchParams.get("_wpnonce")).toBe("abc123");
    expect(back.searchParams.get("workspace_key")).toBe((await readWidgetSettings(db, second, new Date())).embedKey);

    expect((await allow(cookie, second)).status).toBe(200);
    // example.com covers www.example.com too.
    expect(await allowedWebsites(second)).toEqual(["lumenplugins.com"]);
    expect(await allowedWebsites(first)).toEqual([]);
  });

  it("is refused for someone else's, a closed or a read-only workspace, a role that can't manage settings, and an API key", async () => {
    const { workspaceId, me, cookie } = await signedInAs("admin");
    const foreign = await addWorkspace("Someone else's");
    const asAgent = await addWorkspace("Only an agent here");
    await joinWorkspace(me, asAgent, "agent");
    const closed = await addWorkspace("Closed");
    await joinWorkspace(me, closed, "admin");
    await db.update(workspaces).set({ closedAt: new Date().toISOString() }).where(eq(workspaces.id, closed));
    const unpaid = await addWorkspace("Unpaid");
    await joinWorkspace(me, unpaid, "admin");
    readOnly.add(unpaid);

    expect((await allow(cookie, foreign)).status).toBe(403);
    expect((await allow(cookie, asAgent)).status).toBe(403);
    expect((await allow(cookie, closed)).status).toBe(403);
    expect((await allow(cookie, unpaid)).status).toBe(402);
    for (const untouched of [foreign, asAgent, closed, unpaid]) {
      expect(await allowedWebsites(untouched)).toEqual([]);
    }

    const created = await callApi("/api-keys", jsonRequest("POST", { name: "Agent" }, cookie));
    const { secret } = (await created.json()) as { apiKey: ApiKey; secret: string };
    const withKey = { method: "POST", headers: { Authorization: `Bearer ${secret}`, "Content-Type": "application/json" } };
    const byKey = await callApi("/site-connection/allow", { ...withKey, body: JSON.stringify({ returnUrl: RETURN_URL, workspaceId }) });
    expect(byKey.status).toBe(403);
    expect(await allowedWebsites(workspaceId)).toEqual([]);
  });

  it("works from a read-only workspace for a paid one", async () => {
    const { workspaceId: unpaid, me, cookie } = await signedInAs("admin");
    const paid = await addWorkspace("Paid");
    await joinWorkspace(me, paid, "admin");
    readOnly.add(unpaid);
    expect((await allow(cookie, paid)).status).toBe(200);
    expect(await allowedWebsites(paid)).toEqual(["lumenplugins.com"]);
  });
});
