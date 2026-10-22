import { env } from "cloudflare:workers";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import type { Agent, Tag, TicketSummary } from "../src/shared/types";
import { customers, tickets } from "../src/worker/db/schema";
import { purgeExpiredTrash } from "../src/worker/domain/trash";
import { allTrashKinds } from "../src/worker/domain/trash-kinds";
import { jobHandlers } from "../src/worker/jobs/handlers";
import { runDueJobs } from "../src/worker/jobs/run-jobs";
import { getTicket, messageOf, sendWithoutBody, setTicket, signedInAs, ticketRow } from "./support/inbox-world";
import { addAgent, addTag, addTicket, addWorkspace, callApi, db, withCookie } from "./support/world";

const DAY_MS = 24 * 60 * 60_000;

async function listTrash<Item>(cookie: string, kind: string): Promise<Item[]> {
  const response = await callApi(`/trash/${kind}`, withCookie(cookie));
  expect(response.status).toBe(200);
  return (await response.json()) as Item[];
}

describe("Trash", () => {
  it("moves a conversation in, lists it, restores it and deletes it for good", async () => {
    const { workspaceId, cookie } = await signedInAs("admin");
    const ticketId = await addTicket(workspaceId);
    expect((await sendWithoutBody("PUT", `/trash/conversation/${ticketId}`, cookie)).status).toBe(204);
    const inTrash = await listTrash<TicketSummary>(cookie, "conversation");
    expect(inTrash.map((ticket) => ticket.id)).toEqual([ticketId]);
    expect(inTrash[0].trashedAt).not.toBeNull();

    expect((await sendWithoutBody("POST", `/trash/conversation/${ticketId}/restore`, cookie)).status).toBe(204);
    expect(await listTrash(cookie, "conversation")).toEqual([]);

    const notInTrash = await sendWithoutBody("DELETE", `/trash/conversation/${ticketId}`, cookie);
    expect(notInTrash.status).toBe(409);
    expect(await messageOf(notInTrash)).toBe("Only items in Trash can be deleted for good. Move it to Trash first.");

    await sendWithoutBody("PUT", `/trash/conversation/${ticketId}`, cookie);
    expect((await sendWithoutBody("DELETE", `/trash/conversation/${ticketId}`, cookie)).status).toBe(204);
    expect(await ticketRow(ticketId)).toBeUndefined();
  });

  it("brings a tag back on its tickets when it is restored", async () => {
    const { workspaceId, cookie } = await signedInAs("admin");
    const tagId = await addTag(workspaceId);
    const ticketId = await addTicket(workspaceId, { tagIds: [tagId] });
    await sendWithoutBody("PUT", `/trash/tag/${tagId}`, cookie);
    expect((await getTicket(cookie, ticketId)).tagIds).toEqual([]);
    expect((await listTrash<Tag>(cookie, "tag")).map((tag) => tag.id)).toEqual([tagId]);
    await sendWithoutBody("POST", `/trash/tag/restore-all`, cookie);
    expect((await getTicket(cookie, ticketId)).tagIds).toEqual([tagId]);
  });

  it("leaves a trashed agent's conversations unassigned after the agent is restored", async () => {
    const { workspaceId, cookie } = await signedInAs("admin");
    const teammate = await addAgent(workspaceId);
    const ticketId = await addTicket(workspaceId, { assigneeAgentId: teammate.agentId });
    await sendWithoutBody("PUT", `/trash/agent/${teammate.agentId}`, cookie);
    expect((await listTrash<Agent>(cookie, "agent")).map((agent) => agent.id)).toEqual([teammate.agentId]);
    await sendWithoutBody("POST", `/trash/agent/${teammate.agentId}/restore`, cookie);
    expect((await getTicket(cookie, ticketId)).assignee).toEqual({ kind: "none" });
  });

  it("won't trash the Owner or yourself", async () => {
    const { workspaceId, me, cookie } = await signedInAs("admin");
    const owner = await addAgent(workspaceId, { roleId: "owner" });
    const ownerResponse = await sendWithoutBody("PUT", `/trash/agent/${owner.agentId}`, cookie);
    expect(ownerResponse.status).toBe(409);
    expect(await messageOf(ownerResponse)).toBe(`${owner.name} owns this workspace and can't be moved to Trash.`);
    expect(await messageOf(await sendWithoutBody("PUT", `/trash/agent/${me.agentId}`, cookie))).toBe("You can't move yourself to Trash.");
  });

  it("deletes a customer's conversations with them", async () => {
    const { workspaceId, cookie } = await signedInAs("admin");
    const ticketId = await addTicket(workspaceId);
    const { customerId } = await ticketRow(ticketId);
    await sendWithoutBody("PUT", `/trash/customer/${customerId}`, cookie);
    expect((await sendWithoutBody("DELETE", `/trash/customer/${customerId}`, cookie)).status).toBe(204);
    expect(await ticketRow(ticketId)).toBeUndefined();
    expect(await db.query.customers.findFirst({ where: eq(customers.id, customerId) })).toBeUndefined();
  });

  it("wakes a restored ticket whose snooze ran out while it was in Trash", async () => {
    const { workspaceId, cookie } = await signedInAs("admin");
    const ticketId = await addTicket(workspaceId, { snoozedUntil: new Date(Date.now() + 1000).toISOString() });
    await setTicket(workspaceId, ticketId, { trashedAt: new Date().toISOString(), snoozedUntil: new Date(Date.now() - 1000).toISOString() });
    await sendWithoutBody("POST", `/trash/conversation/${ticketId}/restore`, cookie);
    await runDueJobs(db, env, jobHandlers, new Date());
    expect((await getTicket(cookie, ticketId)).snoozedUntil).toBeNull();
  });

  it("checks the role's permission for each kind", async () => {
    const { workspaceId, cookie } = await signedInAs("agent");
    const ticketId = await addTicket(workspaceId);
    const tagId = await addTag(workspaceId);
    expect((await sendWithoutBody("PUT", `/trash/conversation/${ticketId}`, cookie)).status).toBe(403);
    expect((await sendWithoutBody("PUT", `/trash/tag/${tagId}`, cookie)).status).toBe(403);
    expect((await callApi("/trash/team", withCookie(cookie))).status).toBe(403);
    expect((await callApi("/trash/savedReply", withCookie(cookie))).status).toBe(200);
    expect((await callApi("/trash/spaceship", withCookie(cookie))).status).toBe(404);
  });

  it("never touches another workspace's records", async () => {
    const theirs = await addWorkspace("Another company");
    const theirTicket = await addTicket(theirs);
    const theirTag = await addTag(theirs, true);
    const { cookie } = await signedInAs("admin");
    expect((await sendWithoutBody("PUT", `/trash/conversation/${theirTicket}`, cookie)).status).toBe(404);
    expect((await sendWithoutBody("DELETE", `/trash/tag/${theirTag}`, cookie)).status).toBe(404);
    expect(await listTrash(cookie, "tag")).toEqual([]);
  });

  it("deletes for good, every day, what has been in Trash for 30 days", async () => {
    const workspaceId = await addWorkspace();
    const old = await addTicket(workspaceId);
    const recent = await addTicket(workspaceId);
    await setTicket(workspaceId, old, { trashedAt: new Date(Date.now() - 31 * DAY_MS).toISOString() });
    await setTicket(workspaceId, recent, { trashedAt: new Date(Date.now() - 29 * DAY_MS).toISOString() });
    await purgeExpiredTrash(env, db, allTrashKinds(), new Date());
    expect(await ticketRow(old)).toBeUndefined();
    expect((await db.select({ id: tickets.id }).from(tickets).where(eq(tickets.id, recent))).length).toBe(1);
  });
});
