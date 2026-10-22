import { describe, expect, it } from "vitest";
import type { Ticket } from "../src/shared/types";
import { addAgent, addTicket, addWorkspace, callApi, jsonRequest, signInAs } from "./support/world";

async function signedInWorkspace() {
  const workspaceId = await addWorkspace();
  const me = await addAgent(workspaceId);
  const cookie = await signInAs(me);
  return { workspaceId, me, cookie };
}

function accept(cookie: string, ticketId: string): Promise<Response> {
  return callApi(`/tickets/${ticketId}/chat/accept`, jsonRequest("POST", {}, cookie));
}

function end(cookie: string, ticketId: string): Promise<Response> {
  return callApi(`/tickets/${ticketId}/chat/end`, jsonRequest("POST", {}, cookie));
}

describe("accepting a chat", () => {
  it("assigns it to the agent, makes it active and says they joined", async () => {
    const { workspaceId, me, cookie } = await signedInWorkspace();
    const ticketId = await addTicket(workspaceId, { chat: "waiting" });
    const response = await accept(cookie, ticketId);
    expect(response.status).toBe(200);
    const ticket = (await response.json()) as Ticket;
    expect(ticket.assignee).toEqual({ kind: "agent", agentId: me.agentId });
    expect(ticket.chat?.status).toBe("active");
    expect(ticket.chat?.waitingSince).toBeNull();
    expect(ticket.messages.at(-1)?.event).toBe("joined");
  });

  it("tells the second agent that someone already joined", async () => {
    const { workspaceId, cookie } = await signedInWorkspace();
    const teammate = await signInAs(await addAgent(workspaceId));
    const ticketId = await addTicket(workspaceId, { chat: "waiting" });
    expect((await accept(cookie, ticketId)).status).toBe(200);
    const second = await accept(teammate, ticketId);
    expect(second.status).toBe(409);
    expect(await second.json()).toEqual({ message: "Someone has already joined this chat." });
  });

  it("refuses a ticket that isn't a chat", async () => {
    const { workspaceId, cookie } = await signedInWorkspace();
    const ticketId = await addTicket(workspaceId);
    expect((await accept(cookie, ticketId)).status).toBe(400);
  });

  it("is only for roles that work tickets", async () => {
    const workspaceId = await addWorkspace();
    const viewer = await signInAs(await addAgent(workspaceId, { roleId: "reports_only" }));
    const ticketId = await addTicket(workspaceId, { chat: "waiting" });
    expect((await accept(viewer, ticketId)).status).toBe(403);
  });
});

describe("ending a chat", () => {
  it("ends it, takes the customer offline and says so in the thread", async () => {
    const { workspaceId, cookie } = await signedInWorkspace();
    const ticketId = await addTicket(workspaceId, { chat: "active" });
    const response = await end(cookie, ticketId);
    expect(response.status).toBe(200);
    const ticket = (await response.json()) as Ticket;
    expect(ticket.chat).toEqual({ status: "ended", customerOnline: false, waitingSince: null, customerTyping: false });
    expect(ticket.messages.at(-1)?.event).toBe("ended");
  });

  it("refuses a chat that already ended", async () => {
    const { workspaceId, cookie } = await signedInWorkspace();
    const ticketId = await addTicket(workspaceId, { chat: "ended" });
    const response = await end(cookie, ticketId);
    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ message: "This chat has already ended." });
  });
});

describe("workspace isolation", () => {
  it("never accepts or ends another workspace's chat", async () => {
    const mine = await signedInWorkspace();
    const theirs = await signedInWorkspace();
    const waiting = await addTicket(theirs.workspaceId, { chat: "waiting" });
    const active = await addTicket(theirs.workspaceId, { chat: "active" });
    expect((await accept(mine.cookie, waiting)).status).toBe(404);
    expect((await end(mine.cookie, active)).status).toBe(404);
  });
});
