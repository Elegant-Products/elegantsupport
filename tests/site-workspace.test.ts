import { and, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import type { Id, SiteWorkspace } from "../src/shared/types";
import { agents, workspaces } from "../src/worker/db/schema";
import { signedInAs } from "./support/inbox-world";
import { callApi, db, joinWorkspace, jsonRequest, withCookie, type TestAgent } from "./support/world";

/** /connect-store: the WordPress plugin's Connect FluentCart button opens the workspace the website's widget belongs to. */

async function widgetKey(cookie: string): Promise<string> {
  const settings = (await (await callApi("/settings/widget", withCookie(cookie))).json()) as { embedKey: string };
  return settings.embedKey;
}

function open(cookie: string, workspaceKey: string): Promise<Response> {
  return callApi("/site-connection/open-workspace", jsonRequest("POST", { workspaceKey }, cookie));
}

async function opened(cookie: string, workspaceKey: string): Promise<SiteWorkspace> {
  const response = await open(cookie, workspaceKey);
  expect(response.status).toBe(200);
  return (await response.json()) as SiteWorkspace;
}

async function currentWorkspaceId(cookie: string): Promise<Id> {
  return ((await (await callApi("/workspace", withCookie(cookie))).json()) as { id: Id }).id;
}

async function removeFrom(person: TestAgent, workspaceId: Id): Promise<void> {
  await db
    .update(agents)
    .set({ trashedAt: new Date().toISOString() })
    .where(and(eq(agents.workspaceId, workspaceId), eq(agents.userId, person.userId)));
}

const NOBODY_NAMED: SiteWorkspace = { access: "unknown", workspaceName: "", ownerNames: [], switched: false };

describe("Opening the website's workspace", () => {
  it("moves the session there when the person manages its settings, and stays when it's there already", async () => {
    const site = await signedInAs("owner");
    const key = await widgetKey(site.cookie);
    const other = await signedInAs("admin");
    await joinWorkspace(other.me, site.workspaceId, "admin");

    expect(await opened(other.cookie, key)).toMatchObject({ access: "opened", switched: true });
    expect(await currentWorkspaceId(other.cookie)).toBe(site.workspaceId);
    expect(await opened(other.cookie, key)).toMatchObject({ access: "opened", switched: false });
  });

  it("names the owner to someone whose role can't manage settings, and doesn't move them", async () => {
    const site = await signedInAs("owner");
    const other = await signedInAs("admin");
    await joinWorkspace(other.me, site.workspaceId, "agent");

    const answer = await opened(other.cookie, await widgetKey(site.cookie));
    expect(answer).toMatchObject({ access: "noPermission", ownerNames: [site.me.name], switched: false });
    expect(await currentWorkspaceId(other.cookie)).toBe(other.workspaceId);
  });

  it("names the owner to someone removed from it, even when their session was in it", async () => {
    const site = await signedInAs("owner");
    const key = await widgetKey(site.cookie);
    const elsewhere = await signedInAs("admin");
    await joinWorkspace(elsewhere.me, site.workspaceId, "admin");
    await opened(elsewhere.cookie, key);
    await removeFrom(elsewhere.me, site.workspaceId);

    const answer = await opened(elsewhere.cookie, key);
    expect(answer).toMatchObject({ access: "removed", ownerNames: [site.me.name], switched: false });
    expect(answer.workspaceName).not.toBe("");
  });

  it("names nobody to a stranger, for a key it doesn't know, or for a closed workspace", async () => {
    const site = await signedInAs("owner");
    const key = await widgetKey(site.cookie);
    const stranger = await signedInAs("owner");
    expect(await opened(stranger.cookie, key)).toEqual(NOBODY_NAMED);
    expect(await opened(stranger.cookie, "wk_nothing")).toEqual(NOBODY_NAMED);

    await joinWorkspace(stranger.me, site.workspaceId, "admin");
    await db.update(workspaces).set({ closedAt: new Date().toISOString() }).where(eq(workspaces.id, site.workspaceId));
    expect(await opened(stranger.cookie, key)).toEqual(NOBODY_NAMED);
  });

  it("names nobody to someone whose invitation was taken back before they accepted", async () => {
    const site = await signedInAs("owner");
    const invited = await signedInAs("admin");
    await joinWorkspace(invited.me, site.workspaceId, "admin");
    await db
      .update(agents)
      .set({ status: "invited", trashedAt: new Date().toISOString() })
      .where(and(eq(agents.workspaceId, site.workspaceId), eq(agents.userId, invited.me.userId)));
    expect(await opened(invited.cookie, await widgetKey(site.cookie))).toEqual(NOBODY_NAMED);
  });

  it("needs a signed-in person", async () => {
    expect((await open("", "wk_nothing")).status).toBe(401);
  });
});
