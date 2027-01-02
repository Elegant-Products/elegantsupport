import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { DEFAULT_AGENT_PREFERENCES } from "../src/shared/agent-preferences";
import type { Agent, AgentPreferences, SetupChecklist, Workspace } from "../src/shared/types";
import { kbArticles, kbCategories, mailboxes, messages, users, widgetSites, workspaceSettings } from "../src/worker/db/schema";
import { addAgent, addTicket, addWorkspace, callApi, db, jsonRequest, signInAs, withCookie } from "./support/world";

async function signedIn(roleId = "admin") {
  const workspaceId = await addWorkspace();
  const me = await addAgent(workspaceId, { roleId });
  const cookie = await signInAs(me);
  return { workspaceId, me, cookie };
}

async function checklist(cookie: string): Promise<SetupChecklist> {
  return (await (await callApi("/me/setup-checklist", withCookie(cookie))).json()) as SetupChecklist;
}

describe("the workspace", () => {
  it("saves the name, timezone and colour", async () => {
    const { cookie } = await signedIn();
    const response = await callApi("/workspace", jsonRequest("PATCH", { name: "Lumen", timezone: "Asia/Karachi", brandColor: "#aa3344" }, cookie));
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ name: "Lumen", timezone: "Asia/Karachi", brandColor: "#aa3344" });
    const read = (await (await callApi("/workspace", withCookie(cookie))).json()) as Workspace;
    expect(read.name).toBe("Lumen");
  });

  it("refuses an empty name, an unknown timezone and a colour that isn't #rrggbb", async () => {
    const { cookie } = await signedIn();
    for (const patch of [{ name: " " }, { timezone: "Mars/Olympus" }, { brandColor: "red" }]) {
      expect((await callApi("/workspace", jsonRequest("PATCH", patch, cookie))).status).toBe(400);
    }
  });

  it("needs manageSettings", async () => {
    const { cookie } = await signedIn("agent");
    expect((await callApi("/workspace", jsonRequest("PATCH", { name: "Mine" }, cookie))).status).toBe(403);
  });

  it("only ever changes the signed-in agent's own workspace", async () => {
    const theirs = await addWorkspace("Another company");
    const { cookie } = await signedIn();
    await callApi("/workspace", jsonRequest("PATCH", { name: "Ours" }, cookie));
    const other = await addAgent(theirs, { roleId: "admin" });
    const theirCookie = await signInAs(other);
    expect(((await (await callApi("/workspace", withCookie(theirCookie))).json()) as Workspace).name).toBe("Another company");
  });
});

describe("my settings", () => {
  it("set availability", async () => {
    const { cookie } = await signedIn("agent");
    const response = await callApi("/me/availability", jsonRequest("PUT", { availability: "away" }, cookie));
    expect(((await response.json()) as Agent).availability).toBe("away");
    expect((await callApi("/me/availability", jsonRequest("PUT", { availability: "busy" }, cookie))).status).toBe(400);
  });

  it("save preferences whole, and check their shape", async () => {
    const { cookie } = await signedIn("agent");
    expect(await (await callApi("/me/preferences", withCookie(cookie))).json()).toEqual(DEFAULT_AGENT_PREFERENCES);
    const preferences: AgentPreferences = {
      ...DEFAULT_AGENT_PREFERENCES,
      accent: "ocean",
      scheme: "dark",
      shortcuts: { "global.search": "mod+j" },
      sidebarCollapsed: true,
      notifications: { kinds: { mention: { inApp: true, email: false, push: true } }, sound: false, onlyWhenOnline: false },
    };
    const saved = await callApi("/me/preferences", jsonRequest("PUT", preferences, cookie));
    expect(await saved.json()).toEqual(preferences);
    expect(await (await callApi("/me/preferences", withCookie(cookie))).json()).toEqual(preferences);
    const wrong = await callApi("/me/preferences", jsonRequest("PUT", { ...preferences, accent: "neon" }, cookie));
    expect(wrong.status).toBe(400);
  });

  it("belong to each agent", async () => {
    const { workspaceId, cookie } = await signedIn("agent");
    const teammate = await addAgent(workspaceId);
    await callApi("/me/preferences", jsonRequest("PUT", { ...DEFAULT_AGENT_PREFERENCES, accent: "plum" }, cookie));
    const theirs = (await (await callApi("/me/preferences", withCookie(await signInAs(teammate)))).json()) as AgentPreferences;
    expect(theirs.accent).toBe("claret");
  });
});

describe("the setup checklist", () => {
  it("ticks each step from the workspace's own data", async () => {
    const { workspaceId, me, cookie } = await signedIn();
    expect((await checklist(cookie)).completedSteps).toEqual([]);

    // A mailbox that hasn't received forwarded mail yet doesn't connect email.
    const mailboxId = `mb_${crypto.randomUUID()}`;
    await db.insert(mailboxes).values({
      id: mailboxId,
      workspaceId,
      name: "Support",
      supportAddress: "help@example.com",
      forwardingAddress: `${mailboxId}@inbound.example.com`,
      forwardingVerified: false,
      supportAddressConfirmed: false,
      outboundStatus: "not_configured",
      createdAt: new Date().toISOString(),
    });
    expect((await checklist(cookie)).completedSteps).toEqual([]);

    const ticketId = await addTicket(workspaceId);
    await addAgent(workspaceId);
    await db
      .insert(workspaceSettings)
      .values({ workspaceId, kind: "widget", value: { enabled: true, allowedDomains: ["example.com"] }, updatedAt: new Date().toISOString() });
    // An allowed website isn't enough: the widget has to have loaded on it.
    expect((await checklist(cookie)).completedSteps).not.toContain("installWidget");
    const seenAt = new Date().toISOString();
    await db.insert(widgetSites).values({ id: `ws_${crypto.randomUUID()}`, workspaceId, hostname: "www.example.com", firstSeenAt: seenAt, lastSeenAt: seenAt });
    await db.insert(kbCategories).values({
      id: `kc_${crypto.randomUUID()}`,
      workspaceId,
      name: "Start",
      slug: `start-${crypto.randomUUID()}`,
      description: "",
      icon: "rocket",
      position: 0,
    });
    const [category] = await db.select().from(kbCategories).where(eq(kbCategories.workspaceId, workspaceId));
    await db.insert(kbArticles).values({
      id: `kb_${crypto.randomUUID()}`,
      workspaceId,
      categoryId: category.id,
      title: "Install",
      slug: "install",
      body: "",
      status: "published",
      position: 0,
      authorAgentId: null,
      views: 0,
      helpfulCount: 0,
      notHelpfulCount: 0,
      updatedAt: new Date().toISOString(),
      trashedAt: null,
    });
    await db.update(users).set({ avatarUrl: "/photo.png" }).where(eq(users.id, me.userId));
    await callApi("/me/profile", jsonRequest("PATCH", { signature: "Thanks" }, cookie));
    await db.insert(messages).values({
      id: `msg_${crypto.randomUUID()}`,
      workspaceId,
      ticketId,
      kind: "reply",
      authorId: me.agentId,
      authorName: me.name,
      body: "Hi",
      event: null,
      eventTicketId: null,
      eventDetail: null,
      ratingScore: null,
      ratingComment: null,
      signature: null,
      createdAt: new Date().toISOString(),
    });

    expect((await checklist(cookie)).completedSteps).toEqual([
      "connectEmail",
      "installWidget",
      "inviteTeam",
      "publishArticle",
      "setUpProfile",
      "sendFirstReply",
    ]);
  });

  it("is hidden by each agent for themselves", async () => {
    const { workspaceId, cookie } = await signedIn();
    const teammate = await addAgent(workspaceId);
    const hidden = await callApi("/me/setup-checklist", jsonRequest("PUT", { dismissed: true }, cookie));
    expect(((await hidden.json()) as SetupChecklist).dismissed).toBe(true);
    expect((await checklist(await signInAs(teammate))).dismissed).toBe(false);
  });
});
