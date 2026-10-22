import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import type { LiveEvent, TicketPresence } from "../src/shared/types";
import { publishLiveEvent } from "../src/worker/hooks/realtime";
import { openLiveStream } from "./support/event-stream";
import { addAgent, addWorkspace, callApi, jsonRequest, signInAs } from "./support/world";

async function signedInWorkspace() {
  const workspaceId = await addWorkspace();
  const me = await addAgent(workspaceId);
  const cookie = await signInAs(me);
  return { workspaceId, me, cookie };
}

describe("the live event stream", () => {
  it("needs a signed-in agent", async () => {
    const response = await callApi("/live/events");
    expect(response.status).toBe(401);
  });

  it("starts with where replay begins, then sends each event as it is published", async () => {
    const { workspaceId, cookie } = await signedInWorkspace();
    const stream = await openLiveStream(cookie);
    const ready = await stream.next("ready");
    expect(ready.id).toBe("0");

    await publishLiveEvent(env, workspaceId, { type: "ticket_changed", ticketId: "tk_1" });
    const live = await stream.next("live");
    expect(live.data).toEqual({ type: "ticket_changed", ticketId: "tk_1" });
    expect(live.id).toBe("1");
    await stream.close();
  });

  it("replays what was missed after Last-Event-ID", async () => {
    const { workspaceId, cookie } = await signedInWorkspace();
    await publishLiveEvent(env, workspaceId, { type: "ticket_changed", ticketId: "tk_1" });
    await publishLiveEvent(env, workspaceId, { type: "ticket_changed", ticketId: "tk_2" });
    await publishLiveEvent(env, workspaceId, { type: "ticket_changed", ticketId: "tk_3" });

    const stream = await openLiveStream(cookie, "1");
    expect((await stream.next("ready")).id).toBe("3");
    expect((await stream.next("live")).data).toEqual({ type: "ticket_changed", ticketId: "tk_2" });
    expect((await stream.next("live")).data).toEqual({ type: "ticket_changed", ticketId: "tk_3" });
    await stream.close();
  });

  it("asks for a resync when the missed events are no longer kept", async () => {
    const { workspaceId, cookie } = await signedInWorkspace();
    // More than the 500 the object keeps, sent at once to keep the test quick.
    const publishing: Promise<void>[] = [];
    for (let index = 0; index < 502; index += 1) {
      publishing.push(publishLiveEvent(env, workspaceId, { type: "ticket_changed", ticketId: `tk_${index}` }));
    }
    await Promise.all(publishing);
    const stream = await openLiveStream(cookie, "1");
    const resync = await stream.next("live");
    expect(resync.data).toEqual({ type: "resync" } satisfies LiveEvent);
    expect(resync.id).toBe("502");
    await stream.close();
  }, 20_000);

  it("never sends one workspace's events to another", async () => {
    const mine = await signedInWorkspace();
    const theirs = await signedInWorkspace();
    const stream = await openLiveStream(theirs.cookie);
    await stream.next("ready");
    await publishLiveEvent(env, mine.workspaceId, { type: "ticket_changed", ticketId: "tk_secret" });
    expect(await stream.receives("live")).toBe(false);
    await stream.close();
  });
});

describe("presence", () => {
  async function report(cookie: string, body: unknown): Promise<Response> {
    return callApi("/live/presence", jsonRequest("POST", body, cookie));
  }

  it("shows teammates who's on which ticket, never themselves", async () => {
    const { workspaceId, me, cookie } = await signedInWorkspace();
    const mei = await addAgent(workspaceId);
    const meiCookie = await signInAs(mei);
    const myStream = await openLiveStream(cookie);
    const meiStream = await openLiveStream(meiCookie);
    expect((await myStream.next("presence")).data).toEqual([]);
    await meiStream.next("presence");

    expect((await report(meiCookie, { ticketId: "tk_1036", activity: "replying" })).status).toBe(204);
    const seen = (await myStream.next("presence")).data as TicketPresence[];
    expect(seen).toEqual([{ ticketId: "tk_1036", agentId: mei.agentId, agentName: mei.name, activity: "replying" }]);
    expect((await meiStream.next("presence")).data).toEqual([]);

    await report(meiCookie, { ticketId: "tk_1036", activity: null });
    expect((await myStream.next("presence")).data).toEqual([]);
    expect(me.agentId).not.toBe(mei.agentId);
    await myStream.close();
    await meiStream.close();
  });

  it("forgets an agent whose last dashboard closed", async () => {
    const { workspaceId, cookie } = await signedInWorkspace();
    const mei = await addAgent(workspaceId);
    const meiCookie = await signInAs(mei);
    const myStream = await openLiveStream(cookie);
    const meiStream = await openLiveStream(meiCookie);
    await myStream.next("presence");
    await report(meiCookie, { ticketId: "tk_1", activity: "viewing" });
    expect(((await myStream.next("presence")).data as TicketPresence[]).length).toBe(1);

    await meiStream.close();
    expect((await myStream.next("presence")).data).toEqual([]);
    await myStream.close();
  });

  it("ignores a report from an agent with no dashboard connected, since nothing would clear it", async () => {
    const { workspaceId, cookie } = await signedInWorkspace();
    const mei = await addAgent(workspaceId);
    const stream = await openLiveStream(cookie);
    await stream.next("presence");
    expect((await report(await signInAs(mei), { ticketId: "tk_1", activity: "viewing" })).status).toBe(204);
    expect(await stream.receives("presence")).toBe(false);
    await stream.close();
  });

  it("refuses a report that isn't valid", async () => {
    const { cookie } = await signedInWorkspace();
    const response = await report(cookie, { ticketId: "tk_1", activity: "typing" });
    expect(response.status).toBe(400);
  });

  it("is only for roles that work tickets", async () => {
    const workspaceId = await addWorkspace();
    const viewer = await addAgent(workspaceId, { roleId: "reports_only" });
    const response = await report(await signInAs(viewer), { ticketId: "tk_1", activity: "viewing" });
    expect(response.status).toBe(403);
  });

  it("never shows one workspace's presence in another", async () => {
    const mine = await signedInWorkspace();
    const theirs = await signedInWorkspace();
    const myStream = await openLiveStream(mine.cookie);
    const stream = await openLiveStream(theirs.cookie);
    await stream.next("presence");
    await report(mine.cookie, { ticketId: "tk_1", activity: "viewing" });
    expect(await stream.receives("presence")).toBe(false);
    await stream.close();
    await myStream.close();
  });
});
