import { describe, expect, it } from "vitest";
import type { Ticket } from "../src/shared/types";
import { runTogether } from "../src/worker/db/client";
import { addRatingEvent } from "../src/worker/domain/thread";
import { getTicket, messageOf, post, sameCustomer, signedInAs } from "./support/inbox-world";
import { addTicket, addWorkspace, db } from "./support/world";

const HOUR_MS = 60 * 60_000;

function hoursAgo(hours: number): string {
  return new Date(Date.now() - hours * HOUR_MS).toISOString();
}

describe("merging tickets", () => {
  it("moves the messages into the target in time order and closes the source", async () => {
    const { workspaceId, cookie } = await signedInAs();
    const target = await addTicket(workspaceId, { body: "Older question", lastMessageAt: hoursAgo(3) });
    const source = await addTicket(workspaceId, { body: "Newer question", lastMessageAt: hoursAgo(1) });
    await sameCustomer(target, source);

    const response = await post(`/tickets/${source}/merge`, { targetId: target }, cookie);
    expect(response.status).toBe(200);
    const merged = (await response.json()) as Ticket;
    expect(merged.messages.map((message) => message.body || message.event)).toEqual(["Older question", "Newer question", "mergedFrom"]);
    expect(merged.messages[2].eventTicket?.id).toBe(source);
    expect(merged.preview).toBe("Newer question");
    expect(merged.messageCount).toBe(3);

    const closed = await getTicket(cookie, source);
    expect(closed.status).toBe("closed");
    expect(closed.mergedInto?.id).toBe(target);
    expect(closed.messages.map((message) => message.event)).toEqual(["mergedInto"]);
  });

  it("refuses tickets of different customers, itself, and a live chat", async () => {
    const { workspaceId, cookie } = await signedInAs();
    const first = await addTicket(workspaceId);
    const second = await addTicket(workspaceId);
    const otherCustomer = await post(`/tickets/${first}/merge`, { targetId: second }, cookie);
    expect(otherCustomer.status).toBe(400);
    expect(await messageOf(otherCustomer)).toBe("Only tickets from the same customer can be merged.");
    expect((await post(`/tickets/${first}/merge`, { targetId: first }, cookie)).status).toBe(400);

    const chat = await addTicket(workspaceId, { chat: "active" });
    await sameCustomer(first, chat);
    expect((await post(`/tickets/${chat}/merge`, { targetId: first }, cookie)).status).toBe(409);
  });

  it("keeps the newer rating when both tickets were rated", async () => {
    const { workspaceId, cookie } = await signedInAs();
    const target = await addTicket(workspaceId, { body: "Older question", lastMessageAt: hoursAgo(5) });
    const source = await addTicket(workspaceId, { body: "Newer question", lastMessageAt: hoursAgo(3) });
    await sameCustomer(target, source);
    const customer = { customerId: "cu_rater", customerName: "Rater" };
    const olderRating = addRatingEvent(db, workspaceId, { ticketId: target, ...customer, score: "bad", comment: "" }, new Date(Date.now() - 2 * HOUR_MS));
    const newerRating = addRatingEvent(db, workspaceId, { ticketId: source, ...customer, score: "good", comment: "" }, new Date(Date.now() - HOUR_MS));
    await runTogether(db, [...olderRating.statements, ...newerRating.statements]);

    const response = await post(`/tickets/${source}/merge`, { targetId: target }, cookie);
    expect(response.status).toBe(200);
    const merged = (await response.json()) as Ticket;
    const ratings = merged.messages.filter((message) => message.event === "rated");
    expect(ratings).toHaveLength(1);
    expect(ratings[0].rating?.score).toBe("good");
    expect(merged.messageCount).toBe(merged.messages.length);
  });

  it("never merges with another workspace's ticket", async () => {
    const theirTicket = await addTicket(await addWorkspace("Another company"));
    const { workspaceId, cookie } = await signedInAs();
    const ours = await addTicket(workspaceId);
    expect((await post(`/tickets/${ours}/merge`, { targetId: theirTicket }, cookie)).status).toBe(404);
  });
});
