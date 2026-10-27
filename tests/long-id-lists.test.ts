import { env } from "cloudflare:workers";
import { eq, inArray } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { DEFAULT_AGENT_PREFERENCES } from "../src/shared/agent-preferences";
import type { Id, Team } from "../src/shared/types";
import { chunkIds, IDS_PER_QUERY, selectByIds } from "../src/worker/db/client";
import { agents, attachments, customers, messages, notifications, tags, tickets, users } from "../src/worker/db/schema";
import { newId } from "../src/worker/lib/ids";
import { customerWrites, addMailbox, ticketsOf } from "./support/email-world";
import { sendWithoutBody, signedInAs } from "./support/inbox-world";
import { addTag, addTicket, addWorkspace, callApi, db, jsonRequest } from "./support/world";

/**
 * D1 binds at most 100 parameters per query, and the local D1 the tests run on refuses
 * more as well ("too many SQL variables"). Every list of ids that can grow past that
 * goes through chunkIds / selectByIds (db/client.ts).
 */

function idsCalled(prefix: string, count: number): string[] {
  const ids: string[] = [];
  for (let index = 0; index < count; index++) {
    ids.push(`${prefix}${index}`);
  }
  return ids;
}

/** Teammates straight into D1, without hashing a password each (they never sign in). */
async function addTeammates(workspaceId: Id, count: number): Promise<Id[]> {
  const now = new Date().toISOString();
  const agentIds: Id[] = [];
  for (let index = 0; index < count; index++) {
    const userId = newId("us");
    const agentId = newId("ag");
    await db
      .insert(users)
      .values({
        id: userId,
        email: `${userId}@example.com`,
        name: `Agent ${index}`,
        jobTitle: "",
        avatarUrl: null,
        pendingEmail: null,
        passwordHash: "unused",
        createdAt: now,
      });
    await db.insert(agents).values({
      id: agentId,
      workspaceId,
      userId,
      roleId: "agent",
      status: "active",
      availability: "online",
      signature: "",
      preferences: DEFAULT_AGENT_PREFERENCES,
      setupChecklistDismissed: false,
      createdAt: now,
      trashedAt: null,
    });
    agentIds.push(agentId);
  }
  return agentIds;
}

describe("chunkIds and selectByIds", () => {
  it("split a long list into chunks of at most IDS_PER_QUERY", () => {
    const chunks = chunkIds(idsCalled("id", 2 * IDS_PER_QUERY + 1));
    const sizes = chunks.map((chunk) => chunk.length);
    expect(sizes).toEqual([IDS_PER_QUERY, IDS_PER_QUERY, 1]);
    expect(chunkIds([])).toEqual([]);
  });

  it("run one select per chunk and return every chunk's rows", async () => {
    const workspaceId = await addWorkspace();
    const tagIds: Id[] = [];
    for (let index = 0; index < 150; index++) {
      tagIds.push(await addTag(workspaceId));
    }
    const chunkSizes: number[] = [];
    const rows = await selectByIds(tagIds, (chunk) => {
      chunkSizes.push(chunk.length);
      return db.select({ id: tags.id }).from(tags).where(inArray(tags.id, chunk));
    });
    expect(chunkSizes).toEqual([IDS_PER_QUERY, 150 - IDS_PER_QUERY]);
    expect(new Set(rows.map((row) => row.id))).toEqual(new Set(tagIds));
  });

  it("are needed: the local D1 refuses a query with more than 100 parameters", async () => {
    const tooMany = idsCalled("tg_", 101);
    await expect(db.select().from(tags).where(inArray(tags.id, tooMany))).rejects.toThrow();
  });
});

describe("long lists of ids", () => {
  it("thread a reply whose References name hundreds of emails", async () => {
    const workspaceId = await addWorkspace();
    const mailbox = await addMailbox(workspaceId);
    await customerWrites(mailbox, { from: "marco@example.com", messageId: "start@example.com" });
    const references = idsCalled("older-", 250).map((id) => `<${id}@example.com>`);
    references.push("<start@example.com>");
    const result = await customerWrites(mailbox, { from: "marco@example.com", messageId: "reply@example.com", references: references.join(" ") });
    expect(result.rejectedWith).toBeNull();
    const all = await ticketsOf(workspaceId);
    expect(all).toHaveLength(1);
    expect(all[0].messageCount).toBe(2);
  });

  it("delete a customer with more tickets than one query binds, with their files", async () => {
    const { workspaceId, cookie } = await signedInAs("admin");
    const firstTicketId = await addTicket(workspaceId);
    const [first] = await db.select().from(tickets).where(eq(tickets.id, firstTicketId));
    const customerId = first.customerId;
    for (let index = 0; index < 120; index++) {
      const ticketId = await addTicket(workspaceId);
      await db.update(tickets).set({ customerId }).where(eq(tickets.id, ticketId));
    }
    const [message] = await db.select().from(messages).where(eq(messages.ticketId, firstTicketId));
    const storageKey = `${workspaceId}/attachments/att_customer_file`;
    await env.FILES.put(storageKey, "file");
    await db.insert(attachments).values({
      id: newId("att"),
      workspaceId,
      messageId: message.id,
      fileName: "a.txt",
      sizeBytes: 4,
      contentType: "text/plain",
      width: null,
      height: null,
      storageKey,
      createdAt: new Date().toISOString(),
    });

    await sendWithoutBody("PUT", `/trash/customer/${customerId}`, cookie);
    expect((await sendWithoutBody("DELETE", `/trash/customer/${customerId}`, cookie)).status).toBe(204);
    expect(await db.select().from(tickets).where(eq(tickets.customerId, customerId))).toEqual([]);
    expect(await db.query.customers.findFirst({ where: eq(customers.id, customerId) })).toBeUndefined();
    expect(await env.FILES.get(storageKey)).toBeNull();
  });

  it("put the most tags a ticket takes on it", async () => {
    const { workspaceId, cookie } = await signedInAs("agent");
    const ticketId = await addTicket(workspaceId);
    const tagIds: Id[] = [];
    for (let index = 0; index < 100; index++) {
      tagIds.push(await addTag(workspaceId));
    }
    const response = await callApi(`/tickets/${ticketId}`, jsonRequest("PATCH", { tagIds }, cookie));
    expect(response.status).toBe(200);

    const tooMany = [...tagIds, await addTag(workspaceId)];
    expect((await callApi(`/tickets/${ticketId}`, jsonRequest("PATCH", { tagIds: tooMany }, cookie))).status).toBe(400);
  });

  it("save a team with more members than one query binds", async () => {
    const { workspaceId, cookie } = await signedInAs("admin");
    const memberIds = await addTeammates(workspaceId, 120);
    const response = await callApi("/teams", jsonRequest("POST", { name: "Everyone", description: "", memberIds }, cookie));
    expect(response.status).toBe(201);
    const team = (await response.json()) as Team;
    expect(new Set(team.memberIds)).toEqual(new Set(memberIds));
  });

  it("mark hundreds of notifications read at once", async () => {
    const { workspaceId, me, cookie } = await signedInAs("agent");
    const agentId = me.agentId;
    const ticketId = await addTicket(workspaceId);
    const notificationIds: Id[] = [];
    for (let index = 0; index < 150; index++) {
      const id = newId("nt");
      await db
        .insert(notifications)
        .values({
          id,
          workspaceId,
          agentId,
          kind: "customer_message",
          ticketId,
          title: "Marco replied",
          body: "Thanks",
          read: false,
          createdAt: new Date().toISOString(),
        });
      notificationIds.push(id);
    }
    expect((await callApi("/notifications/read", jsonRequest("POST", { notificationIds }, cookie))).status).toBe(204);
    const unread = await db.select().from(notifications).where(eq(notifications.agentId, agentId));
    expect(unread.every((notification) => notification.read)).toBe(true);
  });
});
