import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { MAX_BULK_TICKETS_PER_REQUEST } from "../src/shared/bulk";
import type { BulkTicketResult } from "../src/shared/types";
import { bulkUpdateTickets } from "../src/worker/domain/bulk";
import { memberFor } from "./support/email-world";
import { countingDb } from "./support/query-count";
import { post, sameCustomer, signedInAs } from "./support/inbox-world";
import { addTag, addTicket, addWorkspace } from "./support/world";

async function bulk(cookie: string, body: unknown): Promise<BulkTicketResult> {
  const response = await post("/tickets/bulk", body, cookie);
  expect(response.status).toBe(200);
  return (await response.json()) as BulkTicketResult;
}

describe("bulk changes", () => {
  it("change every ticket that can take it and list the ones that can't", async () => {
    const { workspaceId, cookie } = await signedInAs();
    const first = await addTicket(workspaceId);
    const second = await addTicket(workspaceId);
    const merged = await addTicket(workspaceId);
    await sameCustomer(second, merged);
    await post(`/tickets/${merged}/merge`, { targetId: second }, cookie);

    const result = await bulk(cookie, { ticketIds: [first, merged, second], change: { kind: "priority", priority: "urgent" } });
    expect(result.updated.map((ticket) => ticket.id)).toEqual([first, second]);
    expect(result.updated[0].priority).toBe("urgent");
    expect(result.failed).toEqual([{ ticketId: merged, reason: expect.stringMatching(/^It was merged into #/) }]);
  });

  it("add and remove a tag, keeping the others", async () => {
    const { workspaceId, cookie } = await signedInAs();
    const kept = await addTag(workspaceId);
    const added = await addTag(workspaceId);
    const ticketId = await addTicket(workspaceId, { tagIds: [kept] });
    const afterAdd = await bulk(cookie, { ticketIds: [ticketId], change: { kind: "addTag", tagId: added } });
    expect(afterAdd.updated[0].tagIds).toEqual([kept, added]);
    const afterRemove = await bulk(cookie, { ticketIds: [ticketId], change: { kind: "removeTag", tagId: added } });
    expect(afterRemove.updated[0].tagIds).toEqual([kept]);
  });

  it("refuse a tag in Trash, and moving to Trash without the permission", async () => {
    const { workspaceId, cookie } = await signedInAs();
    const ticketId = await addTicket(workspaceId);
    const trashedTag = await addTag(workspaceId, true);
    const response = await post("/tickets/bulk", { ticketIds: [ticketId], change: { kind: "addTag", tagId: trashedTag } }, cookie);
    expect(response.status).toBe(404);
    expect((await post("/tickets/bulk", { ticketIds: [ticketId], change: { kind: "trash" } }, cookie)).status).toBe(403);
  });

  it("move tickets to Trash and back, and refuse other changes while they're there", async () => {
    const { workspaceId, cookie } = await signedInAs("admin");
    const ticketId = await addTicket(workspaceId);
    const trashed = await bulk(cookie, { ticketIds: [ticketId], change: { kind: "trash" } });
    expect(trashed.updated[0].trashedAt).not.toBeNull();
    const refused = await bulk(cookie, { ticketIds: [ticketId], change: { kind: "status", status: "closed" } });
    expect(refused.failed).toEqual([{ ticketId, reason: "It's in Trash. Restore it first." }]);
    const restored = await bulk(cookie, { ticketIds: [ticketId], change: { kind: "restore" } });
    expect(restored.updated[0].trashedAt).toBeNull();
  });

  it("validate the change, and never touch another workspace's tickets", async () => {
    const theirTicket = await addTicket(await addWorkspace("Another company"));
    const { cookie } = await signedInAs();
    expect((await post("/tickets/bulk", { ticketIds: [theirTicket], change: { kind: "explode" } }, cookie)).status).toBe(400);
    const result = await bulk(cookie, { ticketIds: [theirTicket], change: { kind: "status", status: "closed" } });
    expect(result.failed).toEqual([{ ticketId: theirTicket, reason: "This ticket doesn't exist or was deleted." }]);
  });
});

describe("bulk changes and D1's queries per invocation", () => {
  it("close the most tickets one request takes in well under D1's 1,000 queries", async () => {
    const { workspaceId, me } = await signedInAs("admin");
    const ticketIds: string[] = [];
    for (let index = 0; index < MAX_BULK_TICKETS_PER_REQUEST; index++) {
      ticketIds.push(await addTicket(workspaceId));
    }
    const counted = countingDb(env.DB);
    const result = await bulkUpdateTickets(env, counted.db, await memberFor(me), ticketIds, { kind: "status", status: "closed" }, new Date());
    expect(result.updated).toHaveLength(MAX_BULK_TICKETS_PER_REQUEST);
    expect(counted.queries()).toBeLessThan(600);
  });

  it("refuse more tickets than one request takes", async () => {
    const { workspaceId, cookie } = await signedInAs();
    const ticketIds: string[] = [];
    for (let index = 0; index <= MAX_BULK_TICKETS_PER_REQUEST; index++) {
      ticketIds.push(await addTicket(workspaceId));
    }
    const response = await post("/tickets/bulk", { ticketIds, change: { kind: "priority", priority: "high" } }, cookie);
    expect(response.status).toBe(400);
  });
});
