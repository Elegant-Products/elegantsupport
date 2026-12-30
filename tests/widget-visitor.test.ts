import { and, desc, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import type { WidgetChatSession, WidgetContactSent, WidgetConversation, WidgetVisitorCodeSent, WidgetVisitorHistory } from "../src/shared/types";
import { attachments, messages, outbox, tickets } from "../src/worker/db/schema";
import { createCustomerConversation } from "../src/worker/domain/customer-conversations";
import { putAttachmentFile } from "../src/worker/domain/files";
import { newId } from "../src/worker/lib/ids";
import { addWidget, callWidget } from "./support/widget-world";
import { addAgent, addWorkspace, callApi, db } from "./support/world";
import { env } from "cloudflare:workers";

/** A workspace with its widget and one online agent. */
async function widgetWorkspace(attachments = false) {
  const workspaceId = await addWorkspace("Lumen Plugins");
  await addAgent(workspaceId);
  const embedKey = await addWidget(workspaceId, { attachments });
  return { workspaceId, embedKey };
}

/** A file the widget uploads, as multipart form data, with the chat's or the visitor's token. */
function uploadFile(path: string, token: string, fileName: string): Promise<Response> {
  const form = new FormData();
  form.append("file", new File([`contents of ${fileName}`], fileName, { type: "text/plain" }));
  return callApi(path, { method: "POST", body: form, headers: { Origin: "https://lumenplugins.com", Authorization: `Bearer ${token}` } });
}

async function startChat(embedKey: string, visitorToken: string | null, email = "marco@example.com"): Promise<WidgetChatSession> {
  const response = await callWidget("/widget/chats", "POST", {
    subject: "",
    website: "",
    embedKey,
    name: "Marco",
    email,
    message: "Checkout is broken.",
    turnstileToken: null,
    visitorToken,
  });
  expect(response.status).toBe(201);
  return (await response.json()) as WidgetChatSession;
}

async function sendContactForm(embedKey: string, visitorToken: string | null, email = "marco@example.com"): Promise<WidgetContactSent> {
  const message = { embedKey, name: "Marco", email, subject: "Refund", message: "Please refund my order.", website: "", turnstileToken: null, visitorToken };
  const response = await callWidget("/widget/conversations", "POST", message);
  expect(response.status).toBe(200);
  return (await response.json()) as WidgetContactSent;
}

async function history(visitorToken: string): Promise<WidgetVisitorHistory> {
  const response = await callWidget("/widget/visitor/conversations", "GET", undefined, { token: visitorToken });
  expect(response.status).toBe(200);
  return (await response.json()) as WidgetVisitorHistory;
}

/** An email the customer sent the workspace's mailbox, which no browser started. */
async function emailTicket(workspaceId: string, email: string): Promise<string> {
  const conversation = await createCustomerConversation(
    env,
    db,
    workspaceId,
    {
      channel: "email",
      customer: { email, name: "" },
      subject: "Invoice question",
      body: "Where is my invoice?",
      attachmentIds: [],
      sentFrom: null,
      turnstilePassed: false,
      widgetVisitorId: null,
    },
    new Date(),
  );
  return conversation.ticketId;
}

async function requestCode(embedKey: string, email: string, visitorToken: string | null): Promise<string> {
  const response = await callWidget("/widget/visitor/code", "POST", { embedKey, email, turnstileToken: null, visitorToken });
  expect(response.status).toBe(200);
  return ((await response.json()) as WidgetVisitorCodeSent).visitorToken;
}

/** The six digits in the newest code email to this address. */
async function emailedCode(workspaceId: string, address: string): Promise<string> {
  const [email] = await db
    .select()
    .from(outbox)
    .where(and(eq(outbox.workspaceId, workspaceId), eq(outbox.toAddress, address)))
    .orderBy(desc(outbox.createdAt))
    .limit(1);
  const code = email?.textBody.match(/\b\d{6}\b/)?.[0];
  if (!code) {
    throw new Error("No code email");
  }
  return code;
}

/** Puts a small text file on a message, the way an inbound email or an agent's reply carries one. */
async function attachFile(workspaceId: string, messageId: string, fileName: string): Promise<string> {
  const file = { fileName, contentType: "text/plain", bytes: new TextEncoder().encode(`contents of ${fileName}`) };
  const row = await putAttachmentFile(env, workspaceId, file, messageId, new Date());
  await db.insert(attachments).values(row);
  return row.id;
}

/** An internal note on the ticket, which the customer must never see. */
async function addNote(workspaceId: string, ticketId: string): Promise<string> {
  const messageId = newId("msg");
  await db.insert(messages).values({
    id: messageId,
    workspaceId,
    ticketId,
    kind: "note",
    authorId: "someone",
    authorName: "Sara",
    body: "Internal only.",
    event: null,
    eventTicketId: null,
    eventDetail: null,
    ratingScore: null,
    ratingComment: null,
    signature: null,
    createdAt: new Date().toISOString(),
  });
  return messageId;
}

async function firstMessageOf(ticketId: string): Promise<string> {
  const row = await db.query.messages.findFirst({ where: eq(messages.ticketId, ticketId) });
  return row!.id;
}

function verify(visitorToken: string, code: string): Promise<Response> {
  return callWidget("/widget/visitor/verify", "POST", { code }, { token: visitorToken });
}

describe("a returning visitor's conversations", () => {
  it("lists the chats and messages this browser started, and only those", async () => {
    const { embedKey } = await widgetWorkspace();
    const chat = await startChat(embedKey, null);
    const sent = await sendContactForm(embedKey, chat.visitorToken);
    expect(sent.visitorToken).toBe(chat.visitorToken);

    const mine = await history(chat.visitorToken);
    expect(mine.verifiedEmail).toBeNull();
    expect(mine.conversations.map((conversation) => conversation.channel).sort()).toEqual(["chat", "widget"]);
    expect(mine.conversations.find((conversation) => conversation.channel === "chat")?.chatOpen).toBe(true);

    // Another browser typing the same address sees only its own.
    const stranger = await startChat(embedKey, null);
    expect(stranger.visitorToken).not.toBe(chat.visitorToken);
    expect((await history(stranger.visitorToken)).conversations).toHaveLength(1);
  });

  it("refuses an unknown token and a website that isn't allowed", async () => {
    const { embedKey } = await widgetWorkspace();
    const unknown = await callWidget("/widget/visitor/conversations", "GET", undefined, { token: "f".repeat(64) });
    expect(unknown.status).toBe(401);
    const chat = await startChat(embedKey, null);
    const elsewhere = await callWidget("/widget/visitor/conversations", "GET", undefined, { token: chat.visitorToken, origin: "https://copycat.example" });
    expect(elsewhere.status).toBe(403);
  });

  it("shows every conversation of an address once the visitor types the emailed code", async () => {
    const { workspaceId, embedKey } = await widgetWorkspace();
    const chat = await startChat(embedKey, null);
    const emailed = await emailTicket(workspaceId, "marco@example.com");
    expect((await history(chat.visitorToken)).conversations.map((conversation) => conversation.id)).not.toContain(emailed);

    const token = await requestCode(embedKey, "Marco@Example.com", chat.visitorToken);
    expect(token).toBe(chat.visitorToken);
    const response = await verify(token, await emailedCode(workspaceId, "marco@example.com"));
    expect(response.status).toBe(200);
    const confirmed = (await response.json()) as WidgetVisitorHistory;
    expect(confirmed.verifiedEmail).toBe("marco@example.com");
    expect(confirmed.conversations.map((conversation) => conversation.id)).toContain(emailed);
  });

  it("stops a code after too many wrong tries", async () => {
    const { workspaceId, embedKey } = await widgetWorkspace();
    const token = await requestCode(embedKey, "ana@example.com", null);
    const code = await emailedCode(workspaceId, "ana@example.com");
    const wrong = code === "000000" ? "111111" : "000000";
    for (let attempt = 0; attempt < 5; attempt += 1) {
      expect((await verify(token, wrong)).status).toBe(400);
    }
    expect((await verify(token, code)).status).toBe(400);
    expect((await history(token)).verifiedEmail).toBeNull();
  });

  it("never opens a conversation that isn't the visitor's", async () => {
    const { workspaceId, embedKey } = await widgetWorkspace();
    const chat = await startChat(embedKey, null);
    const someoneElses = await emailTicket(workspaceId, "someone@example.com");
    const response = await callWidget(`/widget/visitor/conversations/${someoneElses}`, "GET", undefined, { token: chat.visitorToken });
    expect(response.status).toBe(404);
  });

  it("reopens a closed conversation when the visitor replies", async () => {
    const { workspaceId, embedKey } = await widgetWorkspace();
    const sent = await sendContactForm(embedKey, null);
    const [ticket] = (await history(sent.visitorToken!)).conversations;
    await db.update(tickets).set({ status: "closed", closedAt: new Date().toISOString() }).where(eq(tickets.id, ticket.id));

    const response = await callWidget(
      `/widget/visitor/conversations/${ticket.id}/messages`,
      "POST",
      { body: "It happened again.", attachmentIds: [] },
      { token: sent.visitorToken! },
    );
    expect(response.status).toBe(200);
    const conversation = (await response.json()) as WidgetConversation;
    expect(conversation.summary.closed).toBe(false);
    expect(conversation.lines.map((line) => line.body)).toEqual(["Please refund my order.", "It happened again."]);
    const row = await db.query.tickets.findFirst({ where: and(eq(tickets.workspaceId, workspaceId), eq(tickets.id, ticket.id)) });
    expect(row?.status).toBe("open");
  });

  it("picks an open chat up again instead of replying by message", async () => {
    const { embedKey } = await widgetWorkspace();
    const chat = await startChat(embedKey, null);
    const [ticket] = (await history(chat.visitorToken)).conversations;

    const reply = await callWidget(
      `/widget/visitor/conversations/${ticket.id}/messages`,
      "POST",
      { body: "Hello?", attachmentIds: [] },
      { token: chat.visitorToken },
    );
    expect(reply.status).toBe(409);

    const resumed = await callWidget(`/widget/visitor/conversations/${ticket.id}/chat`, "POST", {}, { token: chat.visitorToken });
    expect(resumed.status).toBe(200);
    const session = (await resumed.json()) as WidgetChatSession;
    expect(session.chat.status).toBe("waiting");
    const sendInChat = await callWidget("/widget/chat/messages", "POST", { body: "Still there?", attachmentIds: [] }, { token: session.token });
    expect(sendInChat.status).toBe(200);
  });

  it("shows the files on a conversation's messages and downloads them, but never a note's", async () => {
    const { workspaceId, embedKey } = await widgetWorkspace();
    const sent = await sendContactForm(embedKey, null);
    const token = sent.visitorToken!;
    const [ticket] = (await history(token)).conversations;
    const fileId = await attachFile(workspaceId, await firstMessageOf(ticket.id), "receipt.txt");
    const noteFileId = await attachFile(workspaceId, await addNote(workspaceId, ticket.id), "internal.txt");

    const conversation = (await (await callWidget(`/widget/visitor/conversations/${ticket.id}`, "GET", undefined, { token })).json()) as WidgetConversation;
    expect(conversation.lines).toHaveLength(1);
    expect(conversation.lines[0].attachments).toEqual([{ id: fileId, fileName: "receipt.txt", sizeBytes: 23, contentType: "text/plain" }]);

    const download = await callWidget(`/widget/visitor/conversations/${ticket.id}/attachments/${fileId}`, "GET", undefined, { token });
    expect(download.status).toBe(200);
    expect(download.headers.get("Content-Disposition")).toContain("receipt.txt");
    expect(await download.text()).toBe("contents of receipt.txt");

    const noteFile = await callWidget(`/widget/visitor/conversations/${ticket.id}/attachments/${noteFileId}`, "GET", undefined, { token });
    expect(noteFile.status).toBe(404);
    const stranger = await sendContactForm(embedKey, null, "someone@example.com");
    const elsewhere = await callWidget(`/widget/visitor/conversations/${ticket.id}/attachments/${fileId}`, "GET", undefined, { token: stranger.visitorToken! });
    expect(elsewhere.status).toBe(404);
  });

  it("downloads a file in the live chat with the chat's token", async () => {
    const { workspaceId, embedKey } = await widgetWorkspace();
    const chat = await startChat(embedKey, null);
    const [ticket] = (await history(chat.visitorToken)).conversations;
    const fileId = await attachFile(workspaceId, await firstMessageOf(ticket.id), "screenshot.txt");

    const open = (await (await callWidget("/widget/chat", "GET", undefined, { token: chat.token })).json()) as { lines: WidgetConversation["lines"] };
    expect(open.lines[0].attachments.map((file) => file.id)).toEqual([fileId]);
    const download = await callWidget(`/widget/chat/attachments/${fileId}`, "GET", undefined, { token: chat.token });
    expect(await download.text()).toBe("contents of screenshot.txt");
  });

  it("refuses uploads while the widget's files setting is off", async () => {
    const { embedKey } = await widgetWorkspace(false);
    const sent = await sendContactForm(embedKey, null);
    const response = await uploadFile("/widget/visitor/attachments", sent.visitorToken!, "log.txt");
    expect(response.status).toBe(409);
  });

  it("lets a visitor attach files to a reply in an old conversation, files alone included", async () => {
    const { embedKey } = await widgetWorkspace(true);
    const sent = await sendContactForm(embedKey, null);
    const token = sent.visitorToken!;
    const [ticket] = (await history(token)).conversations;

    const upload = await uploadFile("/widget/visitor/attachments", token, "log.txt");
    expect(upload.status).toBe(201);
    const file = (await upload.json()) as { id: string; fileName: string };
    expect(file.fileName).toBe("log.txt");

    const reply = await callWidget(`/widget/visitor/conversations/${ticket.id}/messages`, "POST", { body: "", attachmentIds: [file.id] }, { token });
    expect(reply.status).toBe(200);
    const conversation = (await reply.json()) as WidgetConversation;
    expect(conversation.lines.at(-1)?.attachments.map((attachment) => attachment.id)).toEqual([file.id]);

    // A message with neither text nor files is still refused.
    const empty = await callWidget(`/widget/visitor/conversations/${ticket.id}/messages`, "POST", { body: " ", attachmentIds: [] }, { token });
    expect(empty.status).toBe(400);
  });

  it("lets the customer attach a file in a live chat", async () => {
    const { embedKey } = await widgetWorkspace(true);
    const chat = await startChat(embedKey, null);
    const upload = await uploadFile("/widget/chat/attachments", chat.token, "screenshot.txt");
    expect(upload.status).toBe(201);
    const file = (await upload.json()) as { id: string };
    const sent = await callWidget("/widget/chat/messages", "POST", { body: "Here it is.", attachmentIds: [file.id] }, { token: chat.token });
    expect(sent.status).toBe(200);
    const open = (await sent.json()) as { lines: WidgetConversation["lines"] };
    expect(open.lines.at(-1)?.attachments.map((attachment) => attachment.id)).toEqual([file.id]);
  });

  it("forgets the visitor on sign-out", async () => {
    const { embedKey } = await widgetWorkspace();
    const chat = await startChat(embedKey, null);
    const signOut = await callWidget("/widget/visitor/sign-out", "POST", {}, { token: chat.visitorToken });
    expect(signOut.status).toBe(204);
    const after = await callWidget("/widget/visitor/conversations", "GET", undefined, { token: chat.visitorToken });
    expect(after.status).toBe(401);
  });
});
