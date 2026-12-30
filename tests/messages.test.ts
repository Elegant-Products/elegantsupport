import { env } from "cloudflare:workers";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import type { Message, Ticket } from "../src/shared/types";
import { agents, attachments, customers } from "../src/worker/db/schema";
import { createCustomerConversation } from "../src/worker/domain/customer-conversations";
import { addMailbox, addUpload, getTicket, messageOf, post, setTicket, signedInAs, ticketRow } from "./support/inbox-world";
import { addAgent, addTag, addTicket, addWorkspace, db } from "./support/world";

function reply(body: string, attachmentIds: string[] = []) {
  return { kind: "reply", body, attachmentIds };
}

describe("adding a message", () => {
  it("a reply to a closed ticket moves it to Pending and becomes the preview", async () => {
    const { workspaceId, me, cookie } = await signedInAs();
    const ticketId = await addTicket(workspaceId, { status: "closed" });
    const response = await post(`/tickets/${ticketId}/messages`, reply("Here's the fix."), cookie);
    expect(response.status).toBe(201);
    const message = (await response.json()) as Message;
    expect(message).toMatchObject({ kind: "reply", authorId: me.agentId, authorName: me.name, body: "Here's the fix." });
    const ticket = await getTicket(cookie, ticketId);
    expect(ticket.status).toBe("pending");
    expect(ticket.preview).toBe("Here's the fix.");
    expect(ticket.messageCount).toBe(2);
  });

  it("Send and close saves the reply and closes the ticket in one request, open or already closed", async () => {
    const { workspaceId, cookie } = await signedInAs();
    for (const status of ["open", "closed"] as const) {
      const ticketId = await addTicket(workspaceId, { status });
      const response = await post(`/tickets/${ticketId}/messages`, { ...reply("All done."), finish: "closeTicket" }, cookie);
      expect(response.status).toBe(201);
      const ticket = await getTicket(cookie, ticketId);
      expect(ticket.status).toBe("closed");
      expect(ticket.preview).toBe("All done.");
    }
  });

  it("End chat saves the last message and ends the chat in one request, with Chat ended after the message", async () => {
    const { workspaceId, cookie } = await signedInAs();
    const ticketId = await addTicket(workspaceId, { chat: "active" });
    const response = await post(`/tickets/${ticketId}/messages`, { ...reply("Bye for now."), finish: "endChat" }, cookie);
    expect(response.status).toBe(201);
    const ticket = await getTicket(cookie, ticketId);
    expect(ticket.chat?.status).toBe("ended");
    expect(ticket.status).toBe("open");
    expect(ticket.messages.at(-2)?.body).toBe("Bye for now.");
    expect(ticket.messages.at(-1)?.event).toBe("ended");
  });

  it("a note leaves the status and the preview alone", async () => {
    const { workspaceId, cookie } = await signedInAs();
    const ticketId = await addTicket(workspaceId, { status: "closed", body: "Original question" });
    await post(`/tickets/${ticketId}/messages`, { kind: "note", body: "Checked the logs.", attachmentIds: [] }, cookie);
    const ticket = await getTicket(cookie, ticketId);
    expect(ticket.status).toBe("closed");
    expect(ticket.preview).toBe("Original question");
  });

  it("a message of only files previews as their names and links the files", async () => {
    const { workspaceId, cookie } = await signedInAs();
    const ticketId = await addTicket(workspaceId);
    const first = await addUpload(workspaceId, "error.png");
    const second = await addUpload(workspaceId, "log.txt");
    const message = (await (await post(`/tickets/${ticketId}/messages`, reply("", [first, second]), cookie)).json()) as Message;
    expect(message.attachments.map((file) => file.fileName)).toEqual(["error.png", "log.txt"]);
    expect((await getTicket(cookie, ticketId)).preview).toBe("error.png, log.txt");
  });

  it("an email reply carries the agent's signature, filled in; a chat reply doesn't", async () => {
    const { workspaceId, me, cookie } = await signedInAs();
    await db.update(agents).set({ signature: "{agent.name}, {workspace.name}" }).where(eq(agents.id, me.agentId));
    const emailTicket = await addTicket(workspaceId);
    const chatTicket = await addTicket(workspaceId, { chat: "active" });
    const emailReply = (await (await post(`/tickets/${emailTicket}/messages`, reply("Hi"), cookie)).json()) as Message;
    const chatReply = (await (await post(`/tickets/${chatTicket}/messages`, reply("Hi"), cookie)).json()) as Message;
    expect(emailReply.signature).toBe(`${me.name}, Test workspace`);
    expect(chatReply.signature).toBeNull();
  });

  it("refuses an empty message, a file that isn't uploaded, and a merged ticket", async () => {
    const { workspaceId, cookie } = await signedInAs();
    const ticketId = await addTicket(workspaceId);
    const empty = await post(`/tickets/${ticketId}/messages`, reply("  "), cookie);
    expect(empty.status).toBe(422);
    expect(await messageOf(empty)).toBe("Write a message before sending.");

    const missingFile = await post(`/tickets/${ticketId}/messages`, reply("See attached", ["at_missing"]), cookie);
    expect(missingFile.status).toBe(400);

    const target = await addTicket(workspaceId);
    await setTicket(workspaceId, ticketId, { mergedIntoTicketId: target });
    const merged = await post(`/tickets/${ticketId}/messages`, reply("Hello"), cookie);
    expect(merged.status).toBe(409);
  });

  it("refuses a reply by email whose files are over 7 MB together, but lets a note carry them", async () => {
    const { workspaceId, cookie } = await signedInAs();
    const ticketId = await addTicket(workspaceId);
    const fourMegabytes = 4 * 1024 * 1024;
    const files = [await addUpload(workspaceId, "first.png"), await addUpload(workspaceId, "second.png")];
    for (const attachmentId of files) {
      await db.update(attachments).set({ sizeBytes: fourMegabytes }).where(eq(attachments.id, attachmentId));
    }
    const tooMuch = await post(`/tickets/${ticketId}/messages`, reply("Both logs", files), cookie);
    expect(tooMuch.status).toBe(422);
    expect(await messageOf(tooMuch)).toContain("up to 7 MB of files in all");

    const note = await post(`/tickets/${ticketId}/messages`, { kind: "note", body: "Both logs", attachmentIds: files }, cookie);
    expect(note.status).toBe(201);
  });

  it("needs a role that works tickets", async () => {
    const { workspaceId, cookie } = await signedInAs("writers");
    const ticketId = await addTicket(workspaceId);
    expect((await post(`/tickets/${ticketId}/messages`, reply("Hi"), cookie)).status).toBe(403);
  });

  it("never writes on another workspace's ticket or sends its files", async () => {
    const theirs = await addWorkspace("Another company");
    const theirTicket = await addTicket(theirs);
    const theirFile = await addUpload(theirs);
    const { workspaceId, cookie } = await signedInAs();
    const ourTicket = await addTicket(workspaceId);
    expect((await post(`/tickets/${theirTicket}/messages`, reply("Hi"), cookie)).status).toBe(404);
    expect((await post(`/tickets/${ourTicket}/messages`, reply("Hi", [theirFile]), cookie)).status).toBe(400);
  });
});

function newConversation(mailboxId: string, overrides: Record<string, unknown> = {}) {
  return {
    to: { kind: "email", email: "Lena@Example.com" },
    mailboxId,
    subject: "Your renewal",
    body: "Your licence renews next week.",
    attachmentIds: [],
    status: "pending",
    assignee: { kind: "none" },
    tagIds: [],
    ...overrides,
  };
}

describe("starting a conversation", () => {
  it("creates the customer from a new address, with the status, assignee and tags asked for", async () => {
    const { workspaceId, cookie } = await signedInAs();
    const mailboxId = await addMailbox(workspaceId);
    const teammate = await addAgent(workspaceId);
    const tagId = await addTag(workspaceId);
    const response = await post("/tickets", newConversation(mailboxId, { assignee: { kind: "agent", agentId: teammate.agentId }, tagIds: [tagId] }), cookie);
    expect(response.status).toBe(201);
    const ticket = (await response.json()) as Ticket;
    expect(ticket).toMatchObject({ subject: "Your renewal", status: "pending", channel: "email", customerName: "lena", tagIds: [tagId] });
    expect(ticket.assignee).toEqual({ kind: "agent", agentId: teammate.agentId });
    expect(ticket.messages.map((message) => message.kind)).toEqual(["reply"]);
    const customer = await db.query.customers.findFirst({ where: eq(customers.id, ticket.customerId) });
    expect(customer?.email).toBe("lena@example.com");
  });

  it("adds the customer the way a customer's own first message does, so their name arrives when they write in", async () => {
    const { workspaceId, cookie } = await signedInAs();
    const mailboxId = await addMailbox(workspaceId);
    const started = (await (
      await post("/tickets", newConversation(mailboxId, { to: { kind: "email", email: " Ana.Silva@Example.com " } }), cookie)
    ).json()) as Ticket;
    expect(started.customerName).toBe("ana.silva");

    const answer = await createCustomerConversation(
      env,
      db,
      workspaceId,
      {
        channel: "widget",
        customer: { email: "ana.silva@example.com", name: "Ana Silva" },
        subject: "Thanks",
        body: "Thanks!",
        attachmentIds: [],
        sentFrom: null,
        turnstilePassed: false,
        widgetVisitorId: null,
      },
      new Date(),
    );
    expect(answer).toMatchObject({ newCustomer: false, customer: { id: started.customerId, name: "Ana Silva" } });
  });

  it("reuses the customer who already has the address, and numbers tickets one after another", async () => {
    const { workspaceId, cookie } = await signedInAs();
    const mailboxId = await addMailbox(workspaceId);
    const first = (await (await post("/tickets", newConversation(mailboxId), cookie)).json()) as Ticket;
    const second = (await (await post("/tickets", newConversation(mailboxId, { to: { kind: "email", email: "lena@example.com" } }), cookie)).json()) as Ticket;
    expect(second.customerId).toBe(first.customerId);
    expect(second.number).toBe(first.number + 1);
  });

  it("refuses a bad address, a missing subject and a customer in Trash", async () => {
    const { workspaceId, cookie } = await signedInAs();
    const mailboxId = await addMailbox(workspaceId);
    const badAddress = await post("/tickets", newConversation(mailboxId, { to: { kind: "email", email: "lena" } }), cookie);
    expect(badAddress.status).toBe(422);
    expect(await messageOf(badAddress)).toBe("“lena” isn't an email address. Check it and try again.");
    expect((await post("/tickets", newConversation(mailboxId, { subject: " " }), cookie)).status).toBe(422);

    const ticketId = await addTicket(workspaceId);
    const { customerId } = await ticketRow(ticketId);
    await db.update(customers).set({ trashedAt: new Date().toISOString() }).where(eq(customers.id, customerId));
    const trashed = await post("/tickets", newConversation(mailboxId, { to: { kind: "customer", customerId } }), cookie);
    expect(trashed.status).toBe(409);
  });

  it("never uses another workspace's mailbox, customer or tag", async () => {
    const theirs = await addWorkspace("Another company");
    const theirMailbox = await addMailbox(theirs);
    const theirTicket = await addTicket(theirs);
    const theirTag = await addTag(theirs);
    const { customerId: theirCustomer } = await ticketRow(theirTicket);
    const { workspaceId, cookie } = await signedInAs();
    const mailboxId = await addMailbox(workspaceId);
    expect((await post("/tickets", newConversation(theirMailbox), cookie)).status).toBe(404);
    expect((await post("/tickets", newConversation(mailboxId, { to: { kind: "customer", customerId: theirCustomer } }), cookie)).status).toBe(404);
    expect((await post("/tickets", newConversation(mailboxId, { tagIds: [theirTag] }), cookie)).status).toBe(404);
  });
});
