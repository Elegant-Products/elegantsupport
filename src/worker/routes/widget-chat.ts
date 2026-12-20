import { Hono, type Context } from "hono";
import { createMiddleware } from "hono/factory";
import { z } from "zod";
import type { WidgetChatRating, WidgetChatStart } from "../../shared/types";
import { checkOrigin, findChatSession, type ChatSession } from "../domain/widget-access";
import { readWidgetSettings } from "../domain/widget-settings";
import {
  endWidgetChat,
  getWidgetChat,
  rateWidgetChat,
  readWidgetAttachment,
  sendWidgetMessage,
  setCustomerOnline,
  setWidgetTyping,
} from "../domain/widget-chat";
import { attachmentResponse } from "./files";
import { startWidgetChat } from "../domain/widget-chat-start";
import type { AppEnv } from "../env";
import { readBearerToken } from "../auth/tokens";
import { RequestError } from "../lib/errors";
import { turnstileTokenSchema, visitorTokenSchema } from "../lib/schemas";
import { jsonBody } from "../lib/validation";
import { relayAsEventStream } from "../realtime/event-stream";

/**
 * The website widget's live chat, called from customers' own websites. No cookie:
 * starting a chat returns a session token, sent after that as "Authorization: Bearer".
 * create-worker.ts opens CORS for /api/widget/*; each request then checks its Origin against
 * the workspace's allowed websites. Cloudflare's rate limiter caps chat
 * starts per IP address and every other call per chat.
 */

type WidgetEnv = AppEnv & { Variables: { chatSession: ChatSession } };

export const widgetChatRoutes = new Hono<WidgetEnv>();

function tooMany(): RequestError {
  return new RequestError(429, "That's a lot of messages at once. Wait a minute and try again.");
}

function appOrigin(context: Context): string {
  return new URL(context.req.url).origin;
}

/** For every call after the start: within the rate limit, a live session, from an allowed website. */
const requireChatSession = createMiddleware<WidgetEnv>(async (context, next) => {
  const token = readBearerToken(context);
  if (token === null) {
    throw new RequestError(401, "This chat has expired. Start a new one.");
  }
  const { success } = await context.env.WIDGET_CHAT_CALLS.limit({ key: token });
  if (!success) {
    throw tooMany();
  }
  const session = await findChatSession(context.var.db, token, new Date());
  const settings = await readWidgetSettings(context.var.db, session.workspaceId, new Date());
  checkOrigin(context.req.header("Origin"), appOrigin(context), settings);
  context.set("chatSession", session);
  await next();
});

// ---------- Starting ----------

const startSchema = z.object({
  embedKey: z.string().min(1).max(100),
  name: z.string().max(200),
  email: z.string().max(320),
  message: z.string().max(20_000),
  turnstileToken: turnstileTokenSchema,
  visitorToken: visitorTokenSchema,
}) satisfies z.ZodType<WidgetChatStart>;

widgetChatRoutes.post("/widget/chats", jsonBody(startSchema), async (context) => {
  const address = context.req.header("CF-Connecting-IP") ?? "unknown";
  const { success } = await context.env.WIDGET_CHAT_STARTS.limit({ key: address });
  if (!success) {
    throw tooMany();
  }
  const input = context.req.valid("json");
  const caller = { origin: context.req.header("Origin"), appOrigin: appOrigin(context), ip: context.req.header("CF-Connecting-IP") };
  const session = await startWidgetChat(context.env, context.var.db, input, caller, new Date());
  return context.json(session, 201);
});

// ---------- The open chat ----------

const chat = new Hono<WidgetEnv>();
chat.use(requireChatSession);

const messageSchema = z.object({ body: z.string().max(20_000) });
const typingSchema = z.object({ typing: z.boolean() });
const ratingSchema = z.object({
  score: z.enum(["good", "okay", "bad"]),
  comment: z.string().max(5_000),
}) satisfies z.ZodType<WidgetChatRating>;

chat.get("/", async (context) => {
  return context.json(await getWidgetChat(context.var.db, context.var.chatSession));
});

chat.get("/attachments/:attachmentId", async (context) => {
  const { workspaceId, ticketId } = context.var.chatSession;
  return attachmentResponse(await readWidgetAttachment(context.env, context.var.db, workspaceId, ticketId, context.req.param("attachmentId")));
});

chat.post("/messages", jsonBody(messageSchema), async (context) => {
  const { body } = context.req.valid("json");
  return context.json(await sendWidgetMessage(context.env, context.var.db, context.var.chatSession, body, new Date()));
});

chat.post("/typing", jsonBody(typingSchema), async (context) => {
  await setWidgetTyping(context.env, context.var.db, context.var.chatSession, context.req.valid("json").typing);
  return context.body(null, 204);
});

chat.post("/end", async (context) => {
  return context.json(await endWidgetChat(context.env, context.var.db, context.var.chatSession, new Date()));
});

chat.post("/rating", jsonBody(ratingSchema), async (context) => {
  return context.json(await rateWidgetChat(context.env, context.var.db, context.var.chatSession, context.req.valid("json"), new Date()));
});

/** Tells the widget when the chat changes or a teammate is typing. While it's open, the dashboard shows the customer as online. */
chat.get("/events", async (context) => {
  const { env, executionCtx } = context;
  const { db, chatSession } = context.var;
  await setCustomerOnline(env, db, chatSession, true);
  const connect = new URL("https://realtime/chat");
  connect.searchParams.set("ticketId", chatSession.ticketId);
  const goOffline = () => executionCtx.waitUntil(setCustomerOnline(env, db, chatSession, false));
  return relayAsEventStream(env.REALTIME.getByName(chatSession.workspaceId), connect.toString(), goOffline);
});

widgetChatRoutes.route("/widget/chat", chat);
