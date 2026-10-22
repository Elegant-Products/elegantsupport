import { env } from "cloudflare:workers";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { attachments, customers, messages } from "../src/worker/db/schema";
import { createCustomerConversation, type CustomerConversationInput } from "../src/worker/domain/customer-conversations";
import { addMailbox, ticketRow } from "./support/email-world";
import { addUpload } from "./support/inbox-world";
import { addWorkspace, db } from "./support/world";

function input(overrides: Partial<CustomerConversationInput> = {}): CustomerConversationInput {
  return {
    channel: "widget",
    customer: { email: `${crypto.randomUUID()}@Example.com`, name: "Marco Rossi" },
    subject: "Checkout button stays greyed out",
    body: "Hello, the button stays grey.",
    attachmentIds: [],
    ...overrides,
  };
}

describe("createCustomerConversation", () => {
  it("adds the customer, the numbered ticket and its first message with its files", async () => {
    const workspaceId = await addWorkspace();
    const mailbox = await addMailbox(workspaceId);
    const upload = await addUpload(workspaceId);
    const first = await createCustomerConversation(env, db, workspaceId, input({ attachmentIds: [upload] }), new Date());
    const second = await createCustomerConversation(env, db, workspaceId, input(), new Date());

    expect(first.newCustomer).toBe(true);
    expect(first.customer.email).toBe(first.customer.email.toLowerCase());
    const ticket = await ticketRow(workspaceId, first.ticketId);
    expect(ticket).toMatchObject({ channel: "widget", status: "open", unread: true, messageCount: 1, mailboxId: mailbox.mailboxId, chatStatus: null });
    expect(ticket.preview).toBe("Hello, the button stays grey.");
    expect((await ticketRow(workspaceId, second.ticketId)).number).toBe(ticket.number + 1);

    const [message] = await db.select().from(messages).where(eq(messages.ticketId, first.ticketId));
    expect(message).toMatchObject({ id: first.messageId, kind: "customer", authorId: first.customer.id, authorName: "Marco Rossi" });
    const [file] = await db.select().from(attachments).where(eq(attachments.id, upload));
    expect(file.messageId).toBe(first.messageId);
  });

  it("reuses a customer by address, naming one known only by their address", async () => {
    const workspaceId = await addWorkspace();
    await addMailbox(workspaceId);
    const email = `${crypto.randomUUID()}@example.com`;
    const first = await createCustomerConversation(env, db, workspaceId, input({ customer: { email, name: "" } }), new Date());
    expect(first.customer.name).toBe(email.split("@")[0]);
    await db.update(customers).set({ name: email }).where(eq(customers.id, first.customer.id));

    const again = await createCustomerConversation(env, db, workspaceId, input({ customer: { email: email.toUpperCase(), name: "Ana Silva" } }), new Date());
    expect(again).toMatchObject({ newCustomer: false, customer: { id: first.customer.id, name: "Ana Silva" } });
  });

  it("takes the first line as the subject, and starts a chat waiting for a teammate", async () => {
    const workspaceId = await addWorkspace();
    await addMailbox(workspaceId);
    const long = "This is a very long first line that goes on and on about the checkout button that stays grey after the update";
    const chat = await createCustomerConversation(env, db, workspaceId, input({ channel: "chat", subject: "", body: `${long}\nSecond line` }), new Date());
    const ticket = await ticketRow(workspaceId, chat.ticketId);
    expect(ticket.subject.endsWith("…")).toBe(true);
    expect(ticket.subject.length).toBeLessThanOrEqual(81);
    expect(ticket).toMatchObject({ channel: "chat", chatStatus: "waiting", chatCustomerOnline: true });
  });

  it("needs a mailbox of the workspace's own, and its own uploads", async () => {
    const workspaceId = await addWorkspace();
    await expect(createCustomerConversation(env, db, workspaceId, input(), new Date())).rejects.toThrow("This workspace has no mailbox yet");

    const theirs = await addWorkspace();
    const theirMailbox = await addMailbox(theirs);
    await addMailbox(workspaceId);
    await expect(createCustomerConversation(env, db, workspaceId, input({ mailboxId: theirMailbox.mailboxId }), new Date())).rejects.toThrow(
      "This mailbox doesn't exist or was deleted.",
    );
    const theirUpload = await addUpload(theirs);
    await expect(createCustomerConversation(env, db, workspaceId, input({ attachmentIds: [theirUpload] }), new Date())).rejects.toThrow(
      "One of the files didn't finish uploading",
    );
  });
});
