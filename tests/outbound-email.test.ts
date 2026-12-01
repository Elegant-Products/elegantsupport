import { env } from "cloudflare:workers";
import { and, desc, eq } from "drizzle-orm";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Id, Message } from "../src/shared/types";
import { attachments, automationRules, emailMessages, jobs, mailboxes, messages, outbox, tickets } from "../src/worker/db/schema";
import { getFullTicket } from "../src/worker/domain/ticket-records";
import { addressPart } from "../src/worker/email/addresses";
import { sendReplyEmail, sendSystemEmail } from "../src/worker/hooks/email";
import { jobHandlers } from "../src/worker/jobs/handlers";
import { runDueJobs } from "../src/worker/jobs/run-jobs";
import { newId } from "../src/worker/lib/ids";
import { attachmentStorageKey } from "../src/worker/lib/storage-keys";
import { addMailbox, customerWrites, ticketRow, ticketsOf, tinyPng, type TestMailbox } from "./support/email-world";
import { addAgent, addWorkspace, callApi, db, type TestAgent } from "./support/world";

const POSTMARK_ENV = { ...env, POSTMARK_SERVER_TOKEN: "test-server-token" };

afterEach(() => {
  vi.restoreAllMocks();
});

interface Conversation {
  workspaceId: Id;
  mailbox: TestMailbox;
  agent: TestAgent;
  ticketId: Id;
  /** Unique to the test, since the outbox is shared by every test in the run. */
  customerEmail: string;
  customerMessageId: string;
}

/** A customer's email, so the ticket has a Message-ID to answer. */
async function emailConversation(): Promise<Conversation> {
  const workspaceId = await addWorkspace("Lumen Plugins");
  const mailbox = await addMailbox(workspaceId);
  const agent = await addAgent(workspaceId);
  const customerEmail = `${newId("marco")}@example.com`;
  const customerMessageId = `${newId("first")}@example.com`;
  await customerWrites(mailbox, { from: `Marco Rossi <${customerEmail}>`, messageId: customerMessageId });
  const [ticket] = await ticketsOf(workspaceId);
  return { workspaceId, mailbox, agent, ticketId: ticket.id, customerEmail, customerMessageId };
}

interface ReplyOptions {
  kind?: "reply" | "note";
  authorId?: string;
  authorName?: string;
  withFile?: boolean;
}

/** A reply as the tickets area saves it: the body, the filled-in signature, its files. */
async function addReply(conversation: Conversation, options: ReplyOptions = {}): Promise<Id> {
  const messageId = newId("msg");
  await db.insert(messages).values({
    id: messageId,
    workspaceId: conversation.workspaceId,
    ticketId: conversation.ticketId,
    kind: options.kind ?? "reply",
    authorId: options.authorId ?? conversation.agent.agentId,
    authorName: options.authorName ?? "Sara Malik",
    body: "Clear the **cache** and try again. <script>alert(1)</script>",
    event: null,
    eventTicketId: null,
    eventDetail: null,
    ratingScore: null,
    ratingComment: null,
    signature: "**Sara Malik**  \nSupport, Lumen Plugins",
    createdAt: new Date(Date.now() + 1000).toISOString(),
  });
  if (options.withFile) {
    const attachmentId = newId("att");
    const storageKey = attachmentStorageKey(conversation.workspaceId, attachmentId);
    await env.FILES.put(storageKey, tinyPng());
    await db.insert(attachments).values({
      id: attachmentId,
      workspaceId: conversation.workspaceId,
      messageId,
      fileName: "steps.png",
      sizeBytes: tinyPng().byteLength,
      contentType: "image/png",
      width: 1,
      height: 1,
      storageKey,
      createdAt: new Date().toISOString(),
    });
  }
  return messageId;
}

/** What the once-a-minute cron does: the queued email goes out. */
async function runJobs(runEnv: Env = env): Promise<void> {
  await runDueJobs(db, runEnv, jobHandlers, new Date());
}

async function outboxFor(to: string) {
  return db.select().from(outbox).where(eq(outbox.toAddress, to)).orderBy(desc(outbox.createdAt));
}

describe("sendReplyEmail without a Postmark token", () => {
  it("only queues the reply, so the agent's request never waits on the provider", async () => {
    const conversation = await emailConversation();
    const messageId = await addReply(conversation);
    await sendReplyEmail(env, db, conversation.workspaceId, conversation.ticketId, messageId);
    expect(await outboxFor(conversation.customerEmail)).toHaveLength(0);
    const queued = await db.select().from(jobs).where(eq(jobs.workspaceId, conversation.workspaceId));
    expect(queued).toMatchObject([{ kind: "email.reply", status: "pending" }]);
  });

  it("sends from the mailbox's inbound address while its support address isn't confirmed", async () => {
    const conversation = await emailConversation();
    await db.update(mailboxes).set({ supportAddressConfirmed: false }).where(eq(mailboxes.id, conversation.mailbox.mailboxId));
    const messageId = await addReply(conversation);
    await sendReplyEmail(env, db, conversation.workspaceId, conversation.ticketId, messageId);
    await runJobs();
    const [email] = await outboxFor(conversation.customerEmail);
    expect(email.fromAddress).toBe(`"Sara Malik" <${conversation.mailbox.inboundAddress}>`);
    expect(email.replyTo).toBe(`"Lumen Plugins" <${conversation.mailbox.inboundAddress.replace("@", `+${conversation.ticketId}@`)}>`);
  });

  it("keeps the reply in the outbox, threaded and signed, and sends it only once", async () => {
    const conversation = await emailConversation();
    const messageId = await addReply(conversation, { withFile: true });
    await sendReplyEmail(env, db, conversation.workspaceId, conversation.ticketId, messageId);
    await runJobs();
    await sendReplyEmail(env, db, conversation.workspaceId, conversation.ticketId, messageId);
    await runJobs();

    const kept = await outboxFor(conversation.customerEmail);
    expect(kept).toHaveLength(1);
    const email = kept[0];
    expect(email.fromAddress).toBe(`"Sara Malik" <${conversation.mailbox.supportAddress}>`);
    expect(email.replyTo).toBe(`"Lumen Plugins" <${conversation.mailbox.inboundAddress.replace("@", `+${conversation.ticketId}@`)}>`);
    expect(email.subject).toBe("Re: Checkout button stays greyed out");
    expect(email.textBody).toContain("Support, Lumen Plugins");
    expect(email.htmlBody).toContain("<strong>cache</strong>");
    expect(email.htmlBody).not.toContain("<script>");
    expect(email.headers["In-Reply-To"]).toBe(`<${conversation.customerMessageId}>`);
    expect(email.headers["Message-ID"]).toBe(`<${messageId}.${conversation.ticketId}@inbound.example.com>`);
    expect(email.headers["Auto-Submitted"]).toBeUndefined();
    expect(email.attachments).toEqual([{ fileName: "steps.png", contentType: "image/png", sizeBytes: tinyPng().byteLength }]);
    expect(email.workspaceId).toBe(conversation.workspaceId);
  });

  it("threads the customer's answer back into the ticket", async () => {
    const conversation = await emailConversation();
    const messageId = await addReply(conversation);
    await sendReplyEmail(env, db, conversation.workspaceId, conversation.ticketId, messageId);
    await runJobs();
    await customerWrites(conversation.mailbox, { from: conversation.customerEmail, inReplyTo: `${messageId}.${conversation.ticketId}@inbound.example.com` });
    expect(await ticketsOf(conversation.workspaceId)).toHaveLength(1);
    // The first email and the answer; the test's reply was saved without counting, as only the tickets area counts its own.
    expect((await ticketRow(conversation.workspaceId, conversation.ticketId)).messageCount).toBe(2);
  });

  it("sends no note, and no reply in a chat that is still live", async () => {
    const conversation = await emailConversation();
    const note = await addReply(conversation, { kind: "note" });
    await sendReplyEmail(env, db, conversation.workspaceId, conversation.ticketId, note);
    await runJobs();
    await db.update(tickets).set({ chatStatus: "active" }).where(eq(tickets.id, conversation.ticketId));
    const chatReply = await addReply(conversation);
    await sendReplyEmail(env, db, conversation.workspaceId, conversation.ticketId, chatReply);
    await runJobs();
    expect(await outboxFor(conversation.customerEmail)).toHaveLength(0);
  });

  it("marks an automation's reply as automatic and sends it from the workspace", async () => {
    const conversation = await emailConversation();
    const ruleId = newId("rule");
    await db.insert(automationRules).values({
      id: ruleId,
      workspaceId: conversation.workspaceId,
      name: "Out of hours",
      enabled: true,
      trigger: "conversation_created",
      conditions: [],
      actions: [],
      position: 1,
      lastRunAt: null,
      runCount: 0,
      trashedAt: null,
    });
    const messageId = await addReply(conversation, { authorId: ruleId, authorName: "Out of hours" });
    await sendReplyEmail(env, db, conversation.workspaceId, conversation.ticketId, messageId);
    await runJobs();
    const [email] = await outboxFor(conversation.customerEmail);
    expect(email.fromAddress).toBe(`"Lumen Plugins" <${conversation.mailbox.supportAddress}>`);
    expect(email.headers["Auto-Submitted"]).toBe("auto-replied");
  });

  it("can't send another workspace's message", async () => {
    const conversation = await emailConversation();
    const messageId = await addReply(conversation);
    const otherWorkspace = await addWorkspace();
    await sendReplyEmail(env, db, otherWorkspace, conversation.ticketId, messageId);
    await runJobs();
    expect(await outboxFor(conversation.customerEmail)).toHaveLength(0);
  });
});

describe("sendReplyEmail through Postmark", () => {
  it("posts the email with the server token and records Postmark's id", async () => {
    const conversation = await emailConversation();
    const messageId = await addReply(conversation, { withFile: true });
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json({ ErrorCode: 0, MessageID: "pm-123" }));
    await sendReplyEmail(POSTMARK_ENV, db, conversation.workspaceId, conversation.ticketId, messageId);
    await runJobs(POSTMARK_ENV);

    const [url, init] = fetchSpy.mock.calls[0];
    expect(url).toBe("https://api.postmarkapp.com/email");
    expect(new Headers(init?.headers).get("X-Postmark-Server-Token")).toBe("test-server-token");
    const body = JSON.parse(String(init?.body));
    expect(body).toMatchObject({ To: conversation.customerEmail, MessageStream: "outbound", Subject: "Re: Checkout button stays greyed out" });
    expect(body.Attachments[0]).toMatchObject({ Name: "steps.png", ContentType: "image/png" });
    expect(body.Headers).toContainEqual({ Name: "In-Reply-To", Value: `<${conversation.customerMessageId}>` });

    const sent = await db
      .select()
      .from(emailMessages)
      .where(and(eq(emailMessages.messageId, messageId), eq(emailMessages.direction, "outbound")));
    expect(sent.map((row) => row.headerMessageId).sort()).toEqual([`${messageId}.${conversation.ticketId}@inbound.example.com`, "pm-123@mtasv.net"].sort());
    expect(await outboxFor(conversation.customerEmail)).toHaveLength(0);
  });

  it("tries again later when Postmark can't take it, and gives up when Postmark refuses it", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const conversation = await emailConversation();
    const first = await addReply(conversation);
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("busy", { status: 503 }));
    await sendReplyEmail(POSTMARK_ENV, db, conversation.workspaceId, conversation.ticketId, first);
    await runJobs(POSTMARK_ENV);
    const [retrying] = await db.select().from(jobs).where(eq(jobs.workspaceId, conversation.workspaceId));
    expect(retrying).toMatchObject({ kind: "email.reply", status: "pending", attempts: 1, payload: { ticketId: conversation.ticketId, messageId: first } });
    expect(retrying.lastError).toContain("Postmark answered 503");

    const second = await addReply(conversation);
    vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json({ ErrorCode: 300, Message: "Invalid email request" }, { status: 422 }));
    await sendReplyEmail(POSTMARK_ENV, db, conversation.workspaceId, conversation.ticketId, second);
    await runJobs(POSTMARK_ENV);
    const refused = await db.select().from(jobs).where(eq(jobs.workspaceId, conversation.workspaceId));
    expect(refused.find((job) => job.payload !== null && (job.payload as { messageId: string }).messageId === second)?.status).toBe("done");
  });

  it("moves down the sender addresses while Postmark can't send from one: support, then inbound, then the install's own", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const conversation = await emailConversation();
    const messageId = await addReply(conversation);
    const unverified = () => Response.json({ ErrorCode: 400, Message: "The 'From' address you supplied is not a Sender Signature on your account." }, { status: 422 });
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(unverified())
      .mockResolvedValueOnce(unverified())
      .mockResolvedValueOnce(Response.json({ ErrorCode: 0, MessageID: "pm-fallback" }));
    await sendReplyEmail(POSTMARK_ENV, db, conversation.workspaceId, conversation.ticketId, messageId);
    await runJobs(POSTMARK_ENV);

    const fromAddresses = fetchSpy.mock.calls.map((call) => JSON.parse(String(call[1]?.body)).From);
    expect(fromAddresses).toEqual([
      `"Sara Malik" <${conversation.mailbox.supportAddress}>`,
      `"Sara Malik" <${conversation.mailbox.inboundAddress}>`,
      `"Sara Malik" <${addressPart(env.SYSTEM_EMAIL_FROM)}>`,
    ]);
    const [reply] = await db.select().from(messages).where(eq(messages.id, messageId));
    expect(reply).toMatchObject({ deliveryStatus: "sent", providerMessageId: "pm-fallback" });
  });
});

describe("a reply's delivery", () => {
  const WEBHOOK_PASSWORD = "test-webhook-password";

  async function deliveryOf(conversation: Conversation, messageId: Id): Promise<Message["delivery"]> {
    const ticket = await getFullTicket(db, conversation.workspaceId, conversation.ticketId);
    return ticket.messages.find((message) => message.id === messageId)?.delivery ?? null;
  }

  function postmarkEvent(body: unknown, password: string | null): Promise<Response> {
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (password !== null) {
      headers.Authorization = `Basic ${btoa(`postmark:${password}`)}`;
    }
    return callApi("/email/postmark-events", { method: "POST", headers, body: JSON.stringify(body) });
  }

  function bounce(messageId: string, type = "HardBounce") {
    return {
      RecordType: "Bounce",
      Type: type,
      MessageID: messageId,
      Description: "The server was unable to deliver your message (ex: unknown user, mailbox not found).",
      Email: "x@example.com",
    };
  }

  afterEach(() => {
    Object.assign(env, { POSTMARK_WEBHOOK_PASSWORD: "" });
  });

  it("is sent once Postmark takes it, with Postmark's id kept on the reply", async () => {
    const conversation = await emailConversation();
    const messageId = await addReply(conversation);
    vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json({ ErrorCode: 0, MessageID: "pm-sent-1" }));
    await sendReplyEmail(POSTMARK_ENV, db, conversation.workspaceId, conversation.ticketId, messageId);
    expect(await deliveryOf(conversation, messageId)).toBeNull();
    await runJobs(POSTMARK_ENV);
    expect(await deliveryOf(conversation, messageId)).toEqual({ status: "sent" });
    const [row] = await db.select().from(messages).where(eq(messages.id, messageId));
    expect(row.providerMessageId).toBe("pm-sent-1");
  });

  it("is Not delivered, with Postmark's reason, when Postmark refuses it", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const conversation = await emailConversation();
    const messageId = await addReply(conversation);
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      Response.json({ ErrorCode: 406, Message: "You tried to send to a recipient that has been marked as inactive." }, { status: 422 }),
    );
    await sendReplyEmail(POSTMARK_ENV, db, conversation.workspaceId, conversation.ticketId, messageId);
    await runJobs(POSTMARK_ENV);
    const delivery = await deliveryOf(conversation, messageId);
    expect(delivery?.status).toBe("failed");
    expect(delivery).toMatchObject({ problem: expect.stringContaining("marked as inactive") });
  });

  it("is Not delivered when its last try fails", async () => {
    const conversation = await emailConversation();
    const messageId = await addReply(conversation);
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("busy", { status: 503 }));
    await sendReplyEmail(POSTMARK_ENV, db, conversation.workspaceId, conversation.ticketId, messageId);
    // Five tries already failed; the next one is the last.
    await db.update(jobs).set({ attempts: 5 }).where(eq(jobs.workspaceId, conversation.workspaceId));
    await runJobs(POSTMARK_ENV);
    const [job] = await db.select().from(jobs).where(eq(jobs.workspaceId, conversation.workspaceId));
    expect(job.status).toBe("dead");
    expect(await deliveryOf(conversation, messageId)).toEqual({ status: "failed", problem: expect.stringContaining("Postmark answered 503") });
  });

  it("turns Not delivered when Postmark's webhook reports a hard bounce or a spam complaint, and ignores a soft bounce", async () => {
    Object.assign(env, { POSTMARK_WEBHOOK_PASSWORD: WEBHOOK_PASSWORD });
    const conversation = await emailConversation();
    const bounced = await addReply(conversation);
    const reported = await addReply(conversation);
    const soft = await addReply(conversation);
    await db.update(messages).set({ deliveryStatus: "sent", providerMessageId: "pm-bounced" }).where(eq(messages.id, bounced));
    await db.update(messages).set({ deliveryStatus: "sent", providerMessageId: "pm-reported" }).where(eq(messages.id, reported));
    await db.update(messages).set({ deliveryStatus: "sent", providerMessageId: "pm-soft" }).where(eq(messages.id, soft));

    expect((await postmarkEvent(bounce("pm-bounced"), WEBHOOK_PASSWORD)).status).toBe(204);
    const complaint = {
      RecordType: "SpamComplaint",
      Type: "SpamComplaint",
      MessageID: "pm-reported",
      Description: "The subscriber explicitly marked this message as spam.",
    };
    expect((await postmarkEvent(complaint, WEBHOOK_PASSWORD)).status).toBe(204);
    expect((await postmarkEvent(bounce("pm-soft", "SoftBounce"), WEBHOOK_PASSWORD)).status).toBe(204);
    // An email that isn't a reply (a password reset, say) is answered and ignored.
    expect((await postmarkEvent(bounce("pm-unknown"), WEBHOOK_PASSWORD)).status).toBe(204);

    expect(await deliveryOf(conversation, bounced)).toEqual({ status: "failed", problem: bounce("pm-bounced").Description });
    expect(await deliveryOf(conversation, reported)).toEqual({ status: "failed", problem: complaint.Description });
    expect(await deliveryOf(conversation, soft)).toEqual({ status: "sent" });
  });

  it("only takes Postmark's webhook with the right password, and not at all while it isn't set up", async () => {
    expect((await postmarkEvent(bounce("pm-x"), WEBHOOK_PASSWORD)).status).toBe(404);
    Object.assign(env, { POSTMARK_WEBHOOK_PASSWORD: WEBHOOK_PASSWORD });
    expect((await postmarkEvent(bounce("pm-x"), null)).status).toBe(401);
    expect((await postmarkEvent(bounce("pm-x"), "wrong-password")).status).toBe(401);
    expect((await postmarkEvent({ RecordType: "Bounce" }, WEBHOOK_PASSWORD)).status).toBe(400);
  });
});

describe("sendSystemEmail", () => {
  it("queues account email, sent from SYSTEM_EMAIL_FROM", async () => {
    const to = `${newId("user")}@example.com`;
    const workspaceId = await addWorkspace();
    await sendSystemEmail(env, { workspaceId, to, subject: "Reset your password", text: "Open this link: https://example.com/reset" });
    await runJobs();
    const [email] = await outboxFor(to);
    expect(email).toMatchObject({ fromAddress: env.SYSTEM_EMAIL_FROM, subject: "Reset your password", workspaceId, htmlBody: null });
  });
});
