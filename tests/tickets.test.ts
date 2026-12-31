import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import type { InboxCounts, Ticket, TicketSummary } from "../src/shared/types";
import { tags, tickets } from "../src/worker/db/schema";
import { addAgent, addTag, addTicket, addWorkspace, callApi, db, joinWorkspace, jsonRequest, signInAs, withCookie } from "./support/world";
import type { ListPage } from "../src/shared/pages";

const HOUR_MS = 60 * 60_000;

function hoursFromNow(hours: number): string {
  return new Date(Date.now() + hours * HOUR_MS).toISOString();
}

async function signedInWorkspace() {
  const workspaceId = await addWorkspace();
  const me = await addAgent(workspaceId);
  const cookie = await signInAs(me);
  return { workspaceId, me, cookie };
}

async function list(cookie: string, query: string): Promise<TicketSummary[]> {
  const response = await callApi(`/tickets?${query}`, withCookie(cookie));
  expect(response.status).toBe(200);
  return ((await response.json()) as ListPage<TicketSummary>).items;
}

function ids(tickets: TicketSummary[]): string[] {
  return tickets.map((ticket) => ticket.id);
}

async function patch(cookie: string, ticketId: string, body: unknown): Promise<Response> {
  return callApi(`/tickets/${ticketId}`, jsonRequest("PATCH", body, cookie));
}

describe("ticket lists", () => {
  it("show each view's tickets, using the shared view rules", async () => {
    const { workspaceId, me, cookie } = await signedInWorkspace();
    const unassigned = await addTicket(workspaceId);
    const mine = await addTicket(workspaceId, { assigneeAgentId: me.agentId });
    const pending = await addTicket(workspaceId, { status: "pending", assigneeAgentId: me.agentId });
    const closed = await addTicket(workspaceId, { status: "closed" });
    const snoozed = await addTicket(workspaceId, { snoozedUntil: hoursFromNow(2) });

    expect(ids(await list(cookie, "view=unassigned"))).toEqual([unassigned]);
    expect(new Set(ids(await list(cookie, "view=mine")))).toEqual(new Set([mine, pending]));
    expect(ids(await list(cookie, "view=pending"))).toEqual([pending]);
    expect(ids(await list(cookie, "view=closed"))).toEqual([closed]);
    expect(ids(await list(cookie, "view=snoozed"))).toEqual([snoozed]);
  });

  it("put waiting chats first, longest wait first", async () => {
    const { workspaceId, cookie } = await signedInWorkspace();
    const active = await addTicket(workspaceId, { chat: "active", lastMessageAt: hoursFromNow(-1) });
    const waiting = await addTicket(workspaceId, { chat: "waiting", lastMessageAt: hoursFromNow(-2) });
    expect(ids(await list(cookie, "view=chats"))).toEqual([waiting, active]);
  });

  it("find tickets by subject, customer, number or message text", async () => {
    const { workspaceId, cookie } = await signedInWorkspace();
    const refund = await addTicket(workspaceId, { subject: "Refund for Lumen Forms", body: "Please refund my order" });
    await addTicket(workspaceId, { subject: "Apple Pay missing", body: "Safari" });
    expect(ids(await list(cookie, "view=all&search=REFUND"))).toEqual([refund]);
    expect(ids(await list(cookie, "view=all&search=my%20order"))).toEqual([refund]);
  });

  it("filter by tag, and hide tags in Trash", async () => {
    const { workspaceId, cookie } = await signedInWorkspace();
    const bug = await addTag(workspaceId);
    const oldTag = await addTag(workspaceId, true);
    const tagged = await addTicket(workspaceId, { tagIds: [bug, oldTag] });
    await addTicket(workspaceId);
    const found = await list(cookie, `view=all&tagId=${bug}`);
    expect(ids(found)).toEqual([tagged]);
    expect(found[0].tagIds).toEqual([bug]);
  });

  it("count every view", async () => {
    const { workspaceId, me, cookie } = await signedInWorkspace();
    await addTicket(workspaceId);
    await addTicket(workspaceId, { assigneeAgentId: me.agentId, chat: "active" });
    await addTicket(workspaceId, { status: "closed" });
    await addTicket(workspaceId, { snoozedUntil: hoursFromNow(1) });
    const counts = (await (await callApi("/inbox/counts", withCookie(cookie))).json()) as InboxCounts;
    expect(counts).toEqual({ unassigned: 1, chats: 1, mine: 1, ai: 0, all: 2, pending: 0, snoozed: 1, hasConversations: true });
  });

  it("a brand-new workspace has no conversations yet", async () => {
    const { cookie } = await signedInWorkspace();
    const counts = (await (await callApi("/inbox/counts", withCookie(cookie))).json()) as InboxCounts;
    expect(counts.hasConversations).toBe(false);
  });
});

describe("the unread number of each workspace", () => {
  const unreadByWorkspace = async (cookie: string) => (await callApi("/inbox/unread-by-workspace", withCookie(cookie))).json();

  it("counts unread tickets that are the person's or nobody's, in every workspace they belong to", async () => {
    const { workspaceId, me, cookie } = await signedInWorkspace();
    const opened = await addTicket(workspaceId);
    await addTicket(workspaceId, { assigneeAgentId: me.agentId });
    const teammate = await addAgent(workspaceId);
    await addTicket(workspaceId, { assigneeAgentId: teammate.agentId });

    const secondWorkspace = await addWorkspace("Second brand");
    const meInSecond = await joinWorkspace(me, secondWorkspace);
    await addTicket(secondWorkspace, { assigneeAgentId: meInSecond.agentId });
    // Someone else's workspace never counts.
    await addTicket(await addWorkspace("Not mine"));
    expect(await unreadByWorkspace(cookie)).toEqual([
      { workspaceId, unread: 2 },
      { workspaceId: secondWorkspace, unread: 1 },
    ]);

    await callApi(`/notifications/tickets/${opened}/read`, jsonRequest("POST", {}, cookie));
    expect(await unreadByWorkspace(cookie)).toEqual([
      { workspaceId, unread: 1 },
      { workspaceId: secondWorkspace, unread: 1 },
    ]);
  });
});

describe("opening a notification's ticket from another workspace", () => {
  const enterWorkspaceOf = (ticketId: string, cookie: string) => callApi("/me/enter-ticket-workspace", jsonRequest("POST", { ticketId }, cookie));

  it("moves the session to the ticket's workspace", async () => {
    const { me, cookie } = await signedInWorkspace();
    const secondWorkspace = await addWorkspace("Second brand");
    await joinWorkspace(me, secondWorkspace);
    const ticketId = await addTicket(secondWorkspace);
    expect((await callApi(`/tickets/${ticketId}`, withCookie(cookie))).status).toBe(404);

    expect((await enterWorkspaceOf(ticketId, cookie)).status).toBe(204);
    expect((await callApi(`/tickets/${ticketId}`, withCookie(cookie))).status).toBe(200);
  });

  it("goes nowhere for a workspace the person isn't in", async () => {
    const { workspaceId, cookie } = await signedInWorkspace();
    const own = await addTicket(workspaceId);
    const theirs = await addTicket(await addWorkspace("Not mine"));
    expect((await enterWorkspaceOf(theirs, cookie)).status).toBe(404);
    expect((await callApi(`/tickets/${theirs}`, withCookie(cookie))).status).toBe(404);
    expect((await callApi(`/tickets/${own}`, withCookie(cookie))).status).toBe(200);
  });
});

describe("opening a ticket", () => {
  it("returns the thread, and marks the ticket read only once it is on screen", async () => {
    const { workspaceId, cookie } = await signedInWorkspace();
    const ticketId = await addTicket(workspaceId, { body: "The export stops at 1,000 rows." });
    const ticket = (await (await callApi(`/tickets/${ticketId}`, withCookie(cookie))).json()) as Ticket;
    expect(ticket.unread).toBe(true);
    expect(ticket.messages.map((message) => message.body)).toEqual(["The export stops at 1,000 rows."]);

    expect((await callApi(`/notifications/tickets/${ticketId}/read`, jsonRequest("POST", {}, cookie))).status).toBe(204);
    const seen = (await (await callApi(`/tickets/${ticketId}`, withCookie(cookie))).json()) as Ticket;
    expect(seen.unread).toBe(false);
  });

  it("marks only a ticket of the agent's own workspace", async () => {
    const { cookie } = await signedInWorkspace();
    const theirs = await addTicket(await addWorkspace("Not mine"));
    expect((await callApi(`/notifications/tickets/${theirs}/read`, jsonRequest("POST", {}, cookie))).status).toBe(404);
  });
});

describe("changing a ticket", () => {
  it("closing a live chat ends the chat first and clears the snooze", async () => {
    const { workspaceId, me, cookie } = await signedInWorkspace();
    const ticketId = await addTicket(workspaceId, { chat: "active", snoozedUntil: hoursFromNow(3) });
    const response = await patch(cookie, ticketId, { status: "closed" });
    expect(response.status).toBe(200);
    const ticket = (await response.json()) as Ticket;
    expect(ticket.status).toBe("closed");
    expect(ticket.snoozedUntil).toBeNull();
    expect(ticket.chat).toEqual({ status: "ended", customerOnline: false, waitingSince: null, customerTyping: false });
    const lastMessage = ticket.messages[ticket.messages.length - 1];
    expect(lastMessage).toMatchObject({ kind: "event", event: "ended", authorId: me.agentId });
    expect(ticket.messageCount).toBe(2);
  });

  it("refuses a snooze time that has passed", async () => {
    const { workspaceId, cookie } = await signedInWorkspace();
    const ticketId = await addTicket(workspaceId);
    const response = await patch(cookie, ticketId, { snoozedUntil: hoursFromNow(-1) });
    expect(response.status).toBe(422);
  });

  it("assigns to a teammate, sets priority and replaces tags, keeping links to tags in Trash", async () => {
    const { workspaceId, cookie } = await signedInWorkspace();
    const teammate = await addAgent(workspaceId);
    const oldTag = await addTag(workspaceId);
    const newTag = await addTag(workspaceId);
    const trashedTag = await addTag(workspaceId, true);
    const ticketId = await addTicket(workspaceId, { tagIds: [oldTag, trashedTag] });
    const response = await patch(cookie, ticketId, { assignee: { kind: "agent", agentId: teammate.agentId }, priority: "urgent", tagIds: [newTag] });
    const ticket = (await response.json()) as Ticket;
    expect(ticket.assignee).toEqual({ kind: "agent", agentId: teammate.agentId });
    expect(ticket.priority).toBe("urgent");
    expect(ticket.tagIds).toEqual([newTag]);
    // Restoring the trashed tag brings it back on the ticket.
    await db.update(tags).set({ trashedAt: null }).where(eq(tags.id, trashedTag));
    const restored = (await (await callApi(`/tickets/${ticketId}`, withCookie(cookie))).json()) as Ticket;
    expect(new Set(restored.tagIds)).toEqual(new Set([newTag, trashedTag]));
  });

  it("refuses an unknown status with a clear message", async () => {
    const { workspaceId, cookie } = await signedInWorkspace();
    const ticketId = await addTicket(workspaceId);
    const response = await patch(cookie, ticketId, { status: "archived" });
    expect(response.status).toBe(400);
    const body = (await response.json()) as { message: string };
    expect(body.message).toMatch(/^That request wasn't valid: status/);
  });

  it("records when a ticket closed, and clears it when the ticket opens again", async () => {
    const { workspaceId, cookie } = await signedInWorkspace();
    const ticketId = await addTicket(workspaceId);
    async function closedAtNow(): Promise<string | null> {
      const row = await db.select({ closedAt: tickets.closedAt }).from(tickets).where(eq(tickets.id, ticketId)).get();
      return row?.closedAt ?? null;
    }

    const before = Date.now();
    expect((await patch(cookie, ticketId, { status: "closed" })).status).toBe(200);
    const closedAt = await closedAtNow();
    expect(Date.parse(closedAt ?? "")).toBeGreaterThanOrEqual(before - 1000);

    // Closing a closed ticket again keeps the time it first closed.
    expect((await patch(cookie, ticketId, { status: "closed" })).status).toBe(200);
    expect(await closedAtNow()).toBe(closedAt);

    expect((await patch(cookie, ticketId, { status: "open" })).status).toBe(200);
    expect(await closedAtNow()).toBeNull();
  });
});

describe("workspace isolation", () => {
  it("never shows, opens or changes another workspace's tickets", async () => {
    const theirs = await addWorkspace("Another company");
    const theirTicket = await addTicket(theirs);
    const { workspaceId, cookie } = await signedInWorkspace();
    const ourTicket = await addTicket(workspaceId);

    expect(ids(await list(cookie, "view=all"))).toEqual([ourTicket]);
    expect((await callApi(`/tickets/${theirTicket}`, withCookie(cookie))).status).toBe(404);
    expect((await patch(cookie, theirTicket, { status: "closed" })).status).toBe(404);
  });

  it("never assigns a ticket to another workspace's agent or tag", async () => {
    const theirs = await addWorkspace("Another company");
    const theirAgent = await addAgent(theirs);
    const theirTag = await addTag(theirs);
    const { workspaceId, cookie } = await signedInWorkspace();
    const ticketId = await addTicket(workspaceId);
    expect((await patch(cookie, ticketId, { assignee: { kind: "agent", agentId: theirAgent.agentId } })).status).toBe(404);
    expect((await patch(cookie, ticketId, { tagIds: [theirTag] })).status).toBe(404);
  });
});
