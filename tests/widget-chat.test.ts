import { eq } from "drizzle-orm";
import { describe, expect, it, vi } from "vitest";
import type { Ticket, WidgetChat, WidgetChatSession } from "../src/shared/types";
import { AI_AUTHOR_ID, AI_AUTHOR_NAME } from "../src/worker/ai/author";
import { hashToken } from "../src/worker/auth/tokens";
import { runTogether } from "../src/worker/db/client";
import { agents, users, widgetChatSessions } from "../src/worker/db/schema";
import { addThreadMessage } from "../src/worker/domain/thread";
import { EventStreamReader, openLiveStream } from "./support/event-stream";
import { addSatisfaction, addWidget, callWidget } from "./support/widget-world";
import { addAgent, addWorkspace, callApi, db, jsonRequest, signInAs, withCookie } from "./support/world";

/** A workspace with its widget and one online agent, signed in. */
async function widgetWorkspace() {
  const workspaceId = await addWorkspace();
  const me = await addAgent(workspaceId);
  const cookie = await signInAs(me);
  const embedKey = await addWidget(workspaceId);
  return { workspaceId, me, cookie, embedKey };
}

function startInput(embedKey: string) {
  return { embedKey, name: "Marco Rossi", email: "Marco@Example.com", message: "Hi! The contact form stopped sending emails.", turnstileToken: null };
}

async function startChat(embedKey: string): Promise<WidgetChatSession> {
  const response = await callWidget("/widget/chats", "POST", startInput(embedKey));
  expect(response.status).toBe(201);
  return (await response.json()) as WidgetChatSession;
}

async function ticketAsAgent(cookie: string, ticketId: string): Promise<Ticket> {
  const response = await callApi(`/tickets/${ticketId}`, withCookie(cookie));
  return (await response.json()) as Ticket;
}

/** The ticket a widget chat's token belongs to. */
async function chatTicketId(token: string): Promise<string> {
  const session = await db.query.widgetChatSessions.findFirst({ where: eq(widgetChatSessions.tokenHash, await hashToken(token)) });
  if (!session) {
    throw new Error("No chat for that token");
  }
  return session.ticketId;
}

describe("starting a chat from the widget", () => {
  it("creates a waiting chat ticket for the customer, tells every dashboard and returns a token", async () => {
    const { cookie, embedKey } = await widgetWorkspace();
    const stream = await openLiveStream(cookie);
    await stream.next("ready");

    const session = await startChat(embedKey);
    expect(session.token).toMatch(/^[0-9a-f]{64}$/);
    expect(session.chat.status).toBe("waiting");
    expect(session.chat.lines.map((line) => line.body)).toEqual(["Hi! The contact form stopped sending emails."]);

    const arrived = (await stream.next("live")).data as { type: string; customerName: string; ticketId: string };
    expect(arrived.type).toBe("chat_arrived");
    expect(arrived.customerName).toBe("Marco Rossi");
    const ticket = await ticketAsAgent(cookie, arrived.ticketId);
    expect(ticket.channel).toBe("chat");
    expect(ticket.chat?.status).toBe("waiting");
    expect(ticket.subject).toBe("Hi! The contact form stopped sending emails.");
    expect(ticket.number).toBeGreaterThan(0);

    const notified = await callApi("/notifications", withCookie(cookie));
    expect(((await notified.json()) as Array<{ kind: string }>).map((notification) => notification.kind)).toEqual(["chat_started"]);
    await stream.close();
  });

  it("refuses a website that isn't on the allowed list, and allows www.", async () => {
    const { embedKey } = await widgetWorkspace();
    const elsewhere = await callWidget("/widget/chats", "POST", startInput(embedKey), { origin: "https://copycat.example" });
    expect(elsewhere.status).toBe(403);
    const www = await callWidget("/widget/chats", "POST", startInput(embedKey), { origin: "https://www.lumenplugins.com" });
    expect(www.status).toBe(201);
  });

  it("refuses an unknown embed key", async () => {
    const response = await callWidget("/widget/chats", "POST", startInput("wk_nothing"));
    expect(response.status).toBe(404);
  });

  it("asks for an email when the widget requires one, and a message", async () => {
    const { embedKey } = await widgetWorkspace();
    const noEmail = await callWidget("/widget/chats", "POST", { ...startInput(embedKey), email: "" });
    expect(noEmail.status).toBe(400);
    expect(await noEmail.json()).toEqual({ message: "Enter your email address so we can reply if you leave." });
    const noMessage = await callWidget("/widget/chats", "POST", { ...startInput(embedKey), message: "  " });
    expect(noMessage.status).toBe(400);
    const notJson = await callWidget("/widget/chats", "POST", { embedKey });
    expect(notJson.status).toBe(400);
  });

  it("takes a chat without an email when the widget allows that", async () => {
    const workspaceId = await addWorkspace();
    await addAgent(workspaceId);
    const embedKey = await addWidget(workspaceId, { chatEmail: "optional" });
    const response = await callWidget("/widget/chats", "POST", { ...startInput(embedKey), name: "", email: "" });
    expect(response.status).toBe(201);
  });

  it("offers a message instead when nobody is online or live chat is off", async () => {
    const { me, embedKey } = await widgetWorkspace();
    await db.update(agents).set({ availability: "away" }).where(eq(agents.id, me.agentId));
    const away = await callWidget("/widget/chats", "POST", startInput(embedKey));
    expect(away.status).toBe(409);

    const workspaceId = await addWorkspace();
    await addAgent(workspaceId);
    const off = await callWidget("/widget/chats", "POST", startInput(await addWidget(workspaceId, { liveChat: false })));
    expect(off.status).toBe(409);
  });

  it("limits how many chats one address can start", async () => {
    const { embedKey } = await widgetWorkspace();
    const statuses: number[] = [];
    for (let attempt = 0; attempt < 7; attempt += 1) {
      const response = await callWidget("/widget/chats", "POST", startInput(embedKey), { ip: "203.0.113.9" });
      statuses.push(response.status);
    }
    expect(statuses.slice(0, 5)).toEqual([201, 201, 201, 201, 201]);
    expect(statuses.at(-1)).toBe(429);
  });

  it("answers the browser's CORS preflight", async () => {
    const response = await callApi("/widget/chats", {
      method: "OPTIONS",
      headers: { Origin: "https://lumenplugins.com", "Access-Control-Request-Method": "POST", "Access-Control-Request-Headers": "content-type" },
    });
    expect(response.status).toBe(204);
    expect(response.headers.get("Access-Control-Allow-Origin")).toBe("https://lumenplugins.com");
  });
});

describe("the open chat", () => {
  it("needs the chat's token", async () => {
    const response = await callWidget("/widget/chat", "GET", undefined, { token: "not-a-token" });
    expect(response.status).toBe(401);
    expect((await callWidget("/widget/chat", "GET", undefined)).status).toBe(401);
  });

  it("takes a call without an Origin, as the helpdesk's own pages send a same-origin GET", async () => {
    const { embedKey } = await widgetWorkspace();
    const { token } = await startChat(embedKey);
    const response = await callApi("/widget/chat", { headers: { Authorization: `Bearer ${token}` } });
    expect(response.status).toBe(200);
  });

  it("refuses a call from a website that isn't allowed, even with the token", async () => {
    const { embedKey } = await widgetWorkspace();
    const { token } = await startChat(embedKey);
    const response = await callWidget("/widget/chat", "GET", undefined, { token, origin: "https://copycat.example" });
    expect(response.status).toBe(403);
  });

  it("carries the customer's messages and the teammate's replies, not internal notes", async () => {
    const { cookie, embedKey } = await widgetWorkspace();
    const { token } = await startChat(embedKey);
    const ticketId = await chatTicketId(token);
    expect((await callApi(`/tickets/${ticketId}/chat/accept`, jsonRequest("POST", {}, cookie))).status).toBe(200);

    const sent = await callWidget("/widget/chat/messages", "POST", { body: "Any news?", attachmentIds: [] }, { token });
    expect(sent.status).toBe(200);
    const chat = (await sent.json()) as WidgetChat;
    expect(chat.status).toBe("active");
    expect(chat.lines.map((line) => line.event ?? line.body)).toEqual(["Hi! The contact form stopped sending emails.", "joined", "Any news?"]);

    const ticket = await ticketAsAgent(cookie, ticketId);
    expect(ticket.preview).toBe("Any news?");
    expect(ticket.messageCount).toBe(3);
  });

  it("marks the AI teammate's replies as the AI's", async () => {
    const { workspaceId, embedKey } = await widgetWorkspace();
    const { token } = await startChat(embedKey);
    const ticketId = await chatTicketId(token);
    const added = addThreadMessage(
      db,
      workspaceId,
      {
        ticketId,
        kind: "reply",
        authorId: AI_AUTHOR_ID,
        authorName: AI_AUTHOR_NAME,
        body: "Try clearing the cache.",
        signature: null,
        senderEmail: null,
        files: [],
      },
      new Date(),
    );
    await runTogether(db, added.statements);
    const response = await callWidget("/widget/chat", "GET", undefined, { token });
    const chat = (await response.json()) as WidgetChat;
    expect(chat.lines.map((line) => line.ai)).toEqual([false, true]);
  });

  it("carries the photo of the teammate who replied, and none for the customer", async () => {
    const { me, cookie, embedKey } = await widgetWorkspace();
    await db.update(users).set({ avatarUrl: "/photo.png" }).where(eq(users.id, me.userId));
    const { token } = await startChat(embedKey);
    const ticketId = await chatTicketId(token);
    const reply = { kind: "reply", body: "Looking into it.", attachmentIds: [] };
    expect((await callApi(`/tickets/${ticketId}/messages`, jsonRequest("POST", reply, cookie))).ok).toBe(true);
    const response = await callWidget("/widget/chat", "GET", undefined, { token });
    const chat = (await response.json()) as WidgetChat;
    const photos = chat.lines.filter((line) => line.kind !== "event").map((line) => line.authorPhotoUrl);
    expect(photos).toEqual([null, "/photo.png"]);
  });

  it("shows the customer typing in the dashboard, and online while the widget listens", async () => {
    const { cookie, embedKey } = await widgetWorkspace();
    const { token } = await startChat(embedKey);
    const ticketId = await chatTicketId(token);
    expect((await callWidget("/widget/chat/typing", "POST", { typing: true }, { token })).status).toBe(204);
    expect((await ticketAsAgent(cookie, ticketId)).chat?.customerTyping).toBe(true);

    const events = await callWidget("/widget/chat/events", "GET", undefined, { token });
    expect(events.status).toBe(200);
    expect(events.headers.get("Content-Type")).toBe("text/event-stream");
    const stream = new EventStreamReader(events.body!.getReader());
    expect((await ticketAsAgent(cookie, ticketId)).chat?.customerOnline).toBe(true);

    // A teammate replying shows as typing in the widget; a change to the ticket tells it to fetch again.
    const dashboard = await openLiveStream(cookie);
    await dashboard.next("ready");
    await callApi("/live/presence", jsonRequest("POST", { ticketId, activity: "replying" }, cookie));
    const typing = await stream.next("chat");
    expect((typing.data as { type: string }).type).toBe("agent_typing");
    await callApi(`/tickets/${ticketId}/chat/accept`, jsonRequest("POST", {}, cookie));
    expect((await stream.next("chat")).data).toEqual({ type: "changed" });
    await stream.close();
    await dashboard.close();
  });

  it("keeps the customer online while another page of the website has the chat open", async () => {
    const { cookie, embedKey } = await widgetWorkspace();
    const { token } = await startChat(embedKey);
    const ticketId = await chatTicketId(token);
    const isOnline = async () => (await ticketAsAgent(cookie, ticketId)).chat?.customerOnline;
    const openPage = async () => {
      const events = await callWidget("/widget/chat/events", "GET", undefined, { token });
      return new EventStreamReader(events.body!.getReader());
    };

    const firstPage = await openPage();
    const nextPage = await openPage();
    await firstPage.close();
    expect(await isOnline()).toBe(true);

    await nextPage.close();
    await vi.waitFor(async () => expect(await isOnline()).toBe(false));
  });

  it("ends the chat and then takes a rating once", async () => {
    const { workspaceId, embedKey } = await widgetWorkspace();
    await addSatisfaction(workspaceId);
    const { token } = await startChat(embedKey);
    const early = await callWidget("/widget/chat/rating", "POST", { score: "good", comment: "" }, { token });
    expect(early.status).toBe(409);

    const ended = await callWidget("/widget/chat/end", "POST", {}, { token });
    expect(((await ended.json()) as WidgetChat).status).toBe("ended");
    expect((await callWidget("/widget/chat/end", "POST", {}, { token })).status).toBe(200);
    const blocked = await callWidget("/widget/chat/messages", "POST", { body: "Hello?", attachmentIds: [] }, { token });
    expect(blocked.status).toBe(409);

    const rated = await callWidget("/widget/chat/rating", "POST", { score: "bad", comment: "Too slow" }, { token });
    expect(rated.status).toBe(200);
    expect(((await rated.json()) as WidgetChat).rated).toBe(true);
    const again = await callWidget("/widget/chat/rating", "POST", { score: "good", comment: "" }, { token });
    expect(again.status).toBe(409);
    const invalid = await callWidget("/widget/chat/rating", "POST", { score: "great", comment: "" }, { token });
    expect(invalid.status).toBe(400);
  });

  it("takes no rating when ratings are off", async () => {
    const { embedKey } = await widgetWorkspace();
    const { token } = await startChat(embedKey);
    await callWidget("/widget/chat/end", "POST", {}, { token });
    const response = await callWidget("/widget/chat/rating", "POST", { score: "good", comment: "" }, { token });
    expect(response.status).toBe(409);
  });
});

describe("workspace isolation", () => {
  it("a chat's token reaches only its own chat, and the new chat reaches only its own workspace", async () => {
    const mine = await widgetWorkspace();
    const theirs = await widgetWorkspace();
    const theirStream = await openLiveStream(theirs.cookie);
    await theirStream.next("ready");

    const { token } = await startChat(mine.embedKey);
    expect(await theirStream.receives("live")).toBe(false);
    const theirCount = await callApi("/notifications", withCookie(theirs.cookie));
    expect(await theirCount.json()).toEqual([]);

    // The token opens its own chat and nothing else: no ticket id is ever sent, so there is nothing to swap.
    const chat = (await (await callWidget("/widget/chat", "GET", undefined, { token })).json()) as WidgetChat;
    expect(chat.lines.map((line) => line.body)).toEqual([startInput(mine.embedKey).message]);
    await theirStream.close();
  });
});
