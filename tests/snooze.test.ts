import { env } from "cloudflare:workers";
import { and, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { jobs } from "../src/worker/db/schema";
import { addCustomerMessage } from "../src/worker/domain/customer-messages";
import { jobHandlers } from "../src/worker/jobs/handlers";
import { runDueJobs } from "../src/worker/jobs/run-jobs";
import { getTicket, signedInAs } from "./support/inbox-world";
import { addTicket, callApi, db, jsonRequest } from "./support/world";

const HOUR_MS = 60 * 60_000;

function snooze(cookie: string, ticketId: string, until: string): Promise<Response> {
  return callApi(`/tickets/${ticketId}`, jsonRequest("PATCH", { snoozedUntil: until }, cookie));
}

async function snoozeJobs(workspaceId: string) {
  return db
    .select()
    .from(jobs)
    .where(and(eq(jobs.workspaceId, workspaceId), eq(jobs.kind, "snooze.end")));
}

describe("snooze", () => {
  it("wakes the ticket when its time comes, back in Open with a line in the thread", async () => {
    const { workspaceId, cookie } = await signedInAs();
    const ticketId = await addTicket(workspaceId, { status: "pending" });
    const until = new Date(Date.now() + HOUR_MS);
    expect((await snooze(cookie, ticketId, until.toISOString())).status).toBe(200);
    expect(await snoozeJobs(workspaceId)).toHaveLength(1);

    await runDueJobs(db, env, jobHandlers, new Date(until.getTime() + 1000));
    const ticket = await getTicket(cookie, ticketId);
    expect(ticket.snoozedUntil).toBeNull();
    expect(ticket.status).toBe("open");
    expect(ticket.messages[ticket.messages.length - 1]).toMatchObject({ kind: "event", event: "snoozeEnded" });
  });

  it("ignores the old wake-up when the ticket was snoozed again", async () => {
    const { workspaceId, cookie } = await signedInAs();
    const ticketId = await addTicket(workspaceId);
    const first = new Date(Date.now() + HOUR_MS);
    const later = new Date(Date.now() + 5 * HOUR_MS).toISOString();
    await snooze(cookie, ticketId, first.toISOString());
    await snooze(cookie, ticketId, later);
    await runDueJobs(db, env, jobHandlers, new Date(first.getTime() + 1000));
    expect((await getTicket(cookie, ticketId)).snoozedUntil).toBe(later);
  });

  it("ends early when the customer replies, and a reply reopens a closed ticket", async () => {
    const { workspaceId, cookie } = await signedInAs();
    const snoozed = await addTicket(workspaceId, { snoozedUntil: new Date(Date.now() + HOUR_MS).toISOString() });
    await addCustomerMessage(env, db, workspaceId, snoozed, { body: "Any news?", attachmentIds: [], sender: null }, new Date());
    const woken = await getTicket(cookie, snoozed);
    expect(woken.snoozedUntil).toBeNull();
    expect(woken.messages.map((message) => message.event ?? message.kind)).toEqual(["customer", "customer", "snoozeEnded"]);

    const closed = await addTicket(workspaceId, { status: "closed" });
    await addCustomerMessage(env, db, workspaceId, closed, { body: "It broke again", attachmentIds: [], sender: null }, new Date());
    const reopened = await getTicket(cookie, closed);
    expect(reopened.status).toBe("open");
    expect(reopened.preview).toBe("It broke again");
    expect(reopened.messages[reopened.messages.length - 1]).toMatchObject({ kind: "event", event: "reopened" });
  });
});
