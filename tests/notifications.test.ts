import { env } from "cloudflare:workers";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import type { Id, LiveEvent, Notification, NotificationPreferences } from "../src/shared/types";
import { agents, notifications, tickets } from "../src/worker/db/schema";
import { notifyAgent } from "../src/worker/hooks/realtime";
import { newId } from "../src/worker/lib/ids";
import { openLiveStream } from "./support/event-stream";
import { addAgent, addTicket, addWorkspace, callApi, db, joinWorkspace, jsonRequest, signInAs, withCookie } from "./support/world";

async function signedInWorkspace() {
  const workspaceId = await addWorkspace();
  const me = await addAgent(workspaceId);
  const cookie = await signInAs(me);
  return { workspaceId, me, cookie };
}

async function addNotification(workspaceId: Id, agentId: Id, ticketId: Id, createdAt: string): Promise<Id> {
  const id = newId("nt");
  await db
    .insert(notifications)
    .values({ id, workspaceId, agentId, kind: "customer_message", ticketId, title: "Marco replied", body: "Thanks", read: false, createdAt });
  return id;
}

async function list(cookie: string): Promise<Notification[]> {
  const response = await callApi("/notifications", withCookie(cookie));
  expect(response.status).toBe(200);
  return (await response.json()) as Notification[];
}

async function setPreferences(agentId: Id, notificationPreferences: NotificationPreferences): Promise<void> {
  const agent = await db.query.agents.findFirst({ where: eq(agents.id, agentId) });
  if (!agent) {
    throw new Error("No such agent");
  }
  await db
    .update(agents)
    .set({ preferences: { ...agent.preferences, notifications: notificationPreferences } })
    .where(eq(agents.id, agentId));
}

describe("the bell's list", () => {
  it("is the agent's own, newest first, without tickets in Trash", async () => {
    const { workspaceId, me, cookie } = await signedInWorkspace();
    const teammate = await addAgent(workspaceId);
    const ticketId = await addTicket(workspaceId);
    const trashedTicketId = await addTicket(workspaceId);
    await db.update(tickets).set({ trashedAt: new Date().toISOString() }).where(eq(tickets.id, trashedTicketId));
    const older = await addNotification(workspaceId, me.agentId, ticketId, "2026-10-01T10:00:00.000Z");
    const newer = await addNotification(workspaceId, me.agentId, ticketId, "2026-10-02T10:00:00.000Z");
    await addNotification(workspaceId, me.agentId, trashedTicketId, "2026-10-03T10:00:00.000Z");
    await addNotification(workspaceId, teammate.agentId, ticketId, "2026-10-04T10:00:00.000Z");

    expect((await list(cookie)).map((notification) => notification.id)).toEqual([newer, older]);
  });

  it("marks some, or all, as read", async () => {
    const { workspaceId, me, cookie } = await signedInWorkspace();
    const ticketId = await addTicket(workspaceId);
    const first = await addNotification(workspaceId, me.agentId, ticketId, "2026-10-01T10:00:00.000Z");
    const second = await addNotification(workspaceId, me.agentId, ticketId, "2026-10-02T10:00:00.000Z");

    expect((await callApi("/notifications/read", jsonRequest("POST", { notificationIds: [first] }, cookie))).status).toBe(204);
    let shown = await list(cookie);
    expect(shown.find((notification) => notification.id === first)?.read).toBe(true);
    expect(shown.find((notification) => notification.id === second)?.read).toBe(false);

    expect((await callApi("/notifications/read-all", jsonRequest("POST", {}, cookie))).status).toBe(204);
    shown = await list(cookie);
    expect(shown.every((notification) => notification.read)).toBe(true);
  });

  it("refuses a request that isn't valid", async () => {
    const { cookie } = await signedInWorkspace();
    const response = await callApi("/notifications/read", jsonRequest("POST", { notificationIds: "nt_1" }, cookie));
    expect(response.status).toBe(400);
  });

  it("needs a signed-in agent", async () => {
    expect((await callApi("/notifications")).status).toBe(401);
  });

  it("never shows or marks another agent's or workspace's notifications", async () => {
    const mine = await signedInWorkspace();
    const theirs = await signedInWorkspace();
    const ticketId = await addTicket(theirs.workspaceId);
    const theirNotification = await addNotification(theirs.workspaceId, theirs.me.agentId, ticketId, "2026-10-01T10:00:00.000Z");

    expect(await list(mine.cookie)).toEqual([]);
    await callApi("/notifications/read", jsonRequest("POST", { notificationIds: [theirNotification] }, mine.cookie));
    await callApi("/notifications/read-all", jsonRequest("POST", {}, mine.cookie));
    expect((await list(theirs.cookie))[0].read).toBe(false);
  });
});

describe("notifyAgent", () => {
  const notification = (agentId: Id, ticketId: Id) => ({ agentId, kind: "customer_message" as const, ticketId, title: "Marco replied", body: "Thanks!" });

  it("adds it to the bell and tells the agent's dashboard, with the sound", async () => {
    const { workspaceId, me, cookie } = await signedInWorkspace();
    const ticketId = await addTicket(workspaceId);
    const stream = await openLiveStream(cookie);
    await stream.next("ready");

    await notifyAgent(env, db, workspaceId, notification(me.agentId, ticketId));

    const event = (await stream.next("live")).data as LiveEvent;
    expect(event.type).toBe("notification_created");
    if (event.type === "notification_created") {
      expect(event.notification.title).toBe("Marco replied");
      expect(event.delivery).toEqual({ inApp: true, push: true, sound: true });
    }
    expect((await list(cookie)).length).toBe(1);
    await stream.close();
  });

  it("follows the agent's preferences: no bell when it's off, no sound while Away", async () => {
    const { workspaceId, me, cookie } = await signedInWorkspace();
    const ticketId = await addTicket(workspaceId);
    await setPreferences(me.agentId, {
      kinds: { customer_message: { inApp: false, email: false, push: true } },
      sound: true,
      onlyWhenOnline: true,
    });
    await db.update(agents).set({ availability: "away" }).where(eq(agents.id, me.agentId));
    const stream = await openLiveStream(cookie);
    await stream.next("ready");

    await notifyAgent(env, db, workspaceId, notification(me.agentId, ticketId));

    // Off in the app, and Away holds back push and the sound: nothing reaches the dashboard.
    expect(await stream.receives("live")).toBe(false);
    expect(await list(cookie)).toEqual([]);
    await stream.close();
  });

  it("reaches only the agent it is for", async () => {
    const { workspaceId, me, cookie } = await signedInWorkspace();
    const teammate = await addAgent(workspaceId);
    const ticketId = await addTicket(workspaceId);
    const stream = await openLiveStream(cookie);
    await stream.next("ready");

    await notifyAgent(env, db, workspaceId, notification(teammate.agentId, ticketId));

    expect(await stream.receives("live")).toBe(false);
    expect(await list(cookie)).toEqual([]);
    expect(me.agentId).not.toBe(teammate.agentId);
    await stream.close();
  });

  it("reaches the person's dashboard on another workspace, naming this one, and isn't kept there", async () => {
    const { me, cookie } = await signedInWorkspace();
    const secondWorkspace = await addWorkspace("Second brand");
    const meInSecond = await joinWorkspace(me, secondWorkspace);
    const ticketId = await addTicket(secondWorkspace);
    const stream = await openLiveStream(cookie);
    await stream.next("ready");

    await notifyAgent(env, db, secondWorkspace, notification(meInSecond.agentId, ticketId));

    const event = (await stream.next("live")).data as LiveEvent;
    expect(event).toMatchObject({ type: "notification_elsewhere", workspaceName: "Second brand", notification: { title: "Marco replied", ticketId } });
    // The bell is this workspace's own.
    expect(await list(cookie)).toEqual([]);
    await stream.close();

    const reconnected = await openLiveStream(cookie, "0");
    expect((await reconnected.next("ready")).id).toBe("0");
    expect(await reconnected.receives("live")).toBe(false);
    await reconnected.close();
  });

  it("tells no one else in the person's other workspaces", async () => {
    const { workspaceId, me } = await signedInWorkspace();
    const teammate = await addAgent(workspaceId);
    const teammateCookie = await signInAs(teammate);
    const secondWorkspace = await addWorkspace("Second brand");
    const meInSecond = await joinWorkspace(me, secondWorkspace);
    const stream = await openLiveStream(teammateCookie);
    await stream.next("ready");

    await notifyAgent(env, db, secondWorkspace, notification(meInSecond.agentId, await addTicket(secondWorkspace)));

    expect(await stream.receives("live")).toBe(false);
    await stream.close();
  });

  it("sends nothing to an agent of another workspace", async () => {
    const mine = await signedInWorkspace();
    const theirs = await signedInWorkspace();
    const ticketId = await addTicket(mine.workspaceId);
    await notifyAgent(env, db, mine.workspaceId, notification(theirs.me.agentId, ticketId));
    expect(await list(theirs.cookie)).toEqual([]);
  });
});
