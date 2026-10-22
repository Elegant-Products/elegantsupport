import { env } from "cloudflare:workers";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { attachments, jobs, messages, tags, tickets } from "../src/worker/db/schema";
import { importConversation, IMPORTED_AUTHOR_ID, type ImportedConversation } from "../src/worker/domain/imported-conversations";
import { addAgent, addTicket, addWorkspace, db } from "./support/world";

/** Conversations an importer copies in: whole, in the past, and with nothing reacting to them. */

function conversation(staffEmail: string): ImportedConversation {
  return {
    subject: "Licence won't activate",
    status: "closed",
    channel: "email",
    customer: { email: "Ava@Example.com", name: "Ava Chen" },
    createdAt: "2025-03-01T09:00:00.000Z",
    closedAt: "2025-03-02T10:00:00.000Z",
    tagNames: ["Billing", "billing", "Licences"],
    messages: [
      {
        kind: "customer",
        authorName: "Ava Chen",
        authorEmail: "ava@example.com",
        body: "My licence key says invalid.",
        createdAt: "2025-03-01T09:00:00.000Z",
        files: [
          { fileName: "screenshot.png", contentType: "image/png", bytes: new Uint8Array([1, 2, 3]) },
          { fileName: "setup.exe", contentType: "application/octet-stream", bytes: new Uint8Array([4]) },
        ],
      },
      {
        kind: "note",
        authorName: "Old teammate",
        authorEmail: "gone@elsewhere.com",
        body: "Check the order.",
        createdAt: "2025-03-01T09:30:00.000Z",
        files: [],
      },
      { kind: "reply", authorName: "Sara", authorEmail: staffEmail, body: "Fixed, try again.", createdAt: "2025-03-01T10:00:00.000Z", files: [] },
    ],
  };
}

describe("importing a conversation", () => {
  it("copies the ticket, its messages, files and tags with their own times, and queues nothing", async () => {
    const workspaceId = await addWorkspace();
    await addTicket(workspaceId);
    const sara = await addAgent(workspaceId);
    const jobsBefore = (await db.select().from(jobs).where(eq(jobs.workspaceId, workspaceId))).length;

    const result = await importConversation(env, db, workspaceId, conversation(sara.email.toUpperCase()), new Date());
    expect(result).toMatchObject({ newCustomer: true, skippedFiles: 1 });

    const ticket = await db.select().from(tickets).where(eq(tickets.id, result.ticketId)).get();
    expect(ticket).toMatchObject({
      status: "closed",
      createdAt: "2025-03-01T09:00:00.000Z",
      closedAt: "2025-03-02T10:00:00.000Z",
      lastMessageAt: "2025-03-01T10:00:00.000Z",
      preview: "Fixed, try again.",
      messageCount: 3,
      unread: false,
    });

    const thread = await db.select().from(messages).where(eq(messages.ticketId, result.ticketId)).orderBy(messages.createdAt);
    expect(thread.map((message) => message.authorId)).toEqual([ticket?.customerId, IMPORTED_AUTHOR_ID, sara.agentId]);

    const files = await db.select().from(attachments).where(eq(attachments.messageId, thread[0].id));
    expect(files.map((file) => file.fileName)).toEqual(["screenshot.png"]);
    expect(await env.FILES.get(files[0].storageKey)).not.toBeNull();

    const tagNames = (await db.select().from(tags).where(eq(tags.workspaceId, workspaceId))).map((tag) => tag.name);
    expect(tagNames.sort()).toEqual(["Billing", "Licences"]);
    expect((await db.select().from(jobs).where(eq(jobs.workspaceId, workspaceId))).length).toBe(jobsBefore);
  });

  it("reuses the customer and the tags a later conversation names", async () => {
    const workspaceId = await addWorkspace();
    await addTicket(workspaceId);
    await importConversation(env, db, workspaceId, conversation("nobody@example.com"), new Date());
    const second = await importConversation(env, db, workspaceId, conversation("nobody@example.com"), new Date());
    expect(second.newCustomer).toBe(false);
    expect((await db.select().from(tags).where(eq(tags.workspaceId, workspaceId))).length).toBe(2);
  });

  it("needs a mailbox for the conversations to land in", async () => {
    const workspaceId = await addWorkspace();
    await expect(importConversation(env, db, workspaceId, conversation("nobody@example.com"), new Date())).rejects.toThrow(/no mailbox/);
  });
});
