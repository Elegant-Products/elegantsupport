import { Hono, type Context } from "hono";
import { createMiddleware } from "hono/factory";
import { z } from "zod";
import type { WidgetVisitorCodeCheck, WidgetVisitorCodeRequest } from "../../shared/types";
import { contactSendAllowed } from "../domain/contact-form";
import { checkOrigin } from "../domain/widget-access";
import {
  getVisitorConversation,
  listVisitorConversations,
  readVisitorAttachment,
  replyToVisitorConversation,
  resumeVisitorChat,
} from "../domain/widget-history";
import { attachmentResponse } from "./files";
import { readWidgetSettings } from "../domain/widget-settings";
import { findVisitor, forgetVisitor, sendVisitorCode, verifyVisitorCode, type WidgetVisitor } from "../domain/widget-visitors";
import type { AppEnv } from "../env";
import { readBearerToken } from "../auth/tokens";
import { RequestError } from "../lib/errors";
import { turnstileTokenSchema, visitorTokenSchema } from "../lib/schemas";
import { jsonBody } from "../lib/validation";

/**
 * A returning visitor's conversations in the website widget, called from customers'
 * own websites like the live chat (widget-chat.ts). Asking for a sign-in code is public
 * and shares the contact form's per-IP limit, since both send email. Every other call
 * carries the visitor's token as "Authorization: Bearer", is limited per visitor, and
 * must come from one of the workspace's allowed websites.
 */

type VisitorEnv = AppEnv & { Variables: { visitor: WidgetVisitor; visitorToken: string } };

export const widgetVisitorRoutes = new Hono<VisitorEnv>();

function tooMany(): RequestError {
  return new RequestError(429, "That's a lot at once. Wait a minute and try again.");
}

function appOrigin(context: Context): string {
  return new URL(context.req.url).origin;
}

/** Within the rate limit, a visitor that still exists, from one of the workspace's allowed websites, with the widget turned on. */
const requireVisitor = createMiddleware<VisitorEnv>(async (context, next) => {
  const token = readBearerToken(context);
  if (token === null) {
    throw new RequestError(401, "Confirm your email again to see your conversations.");
  }
  const { success } = await context.env.WIDGET_CHAT_CALLS.limit({ key: token });
  if (!success) {
    throw tooMany();
  }
  const now = new Date();
  const visitor = await findVisitor(context.var.db, token, now);
  const settings = await readWidgetSettings(context.var.db, visitor.workspaceId, now);
  checkOrigin(context.req.header("Origin"), appOrigin(context), settings);
  if (!settings.enabled) {
    throw new RequestError(409, "This widget is turned off.");
  }
  context.set("visitor", visitor);
  context.set("visitorToken", token);
  await next();
});

// ---------- Signing in with a code ----------

const codeRequestSchema = z.object({
  embedKey: z.string().min(1).max(100),
  email: z.string().max(320),
  turnstileToken: turnstileTokenSchema,
  visitorToken: visitorTokenSchema,
}) satisfies z.ZodType<WidgetVisitorCodeRequest>;

const codeCheckSchema = z.object({ code: z.string().max(20) }) satisfies z.ZodType<WidgetVisitorCodeCheck>;

widgetVisitorRoutes.post("/widget/visitor/code", jsonBody(codeRequestSchema), async (context) => {
  const address = context.req.header("CF-Connecting-IP");
  if (!(await contactSendAllowed(context.env, address))) {
    throw tooMany();
  }
  const input = context.req.valid("json");
  const caller = { embedKey: input.embedKey, origin: context.req.header("Origin"), appOrigin: appOrigin(context), ip: address };
  return context.json(await sendVisitorCode(context.env, context.var.db, input, caller, new Date()));
});

widgetVisitorRoutes.post("/widget/visitor/verify", requireVisitor, jsonBody(codeCheckSchema), async (context) => {
  const { db, visitor } = context.var;
  const confirmed = await verifyVisitorCode(db, visitor, context.req.valid("json").code, new Date());
  return context.json(await listVisitorConversations(db, confirmed));
});

widgetVisitorRoutes.post("/widget/visitor/sign-out", requireVisitor, async (context) => {
  await forgetVisitor(context.var.db, context.var.visitor);
  return context.body(null, 204);
});

// ---------- Conversations ----------

const replySchema = z.object({ body: z.string().max(20_000) });

widgetVisitorRoutes.get("/widget/visitor/conversations", requireVisitor, async (context) => {
  return context.json(await listVisitorConversations(context.var.db, context.var.visitor));
});

widgetVisitorRoutes.get("/widget/visitor/conversations/:id", requireVisitor, async (context) => {
  return context.json(await getVisitorConversation(context.var.db, context.var.visitor, context.req.param("id")));
});

widgetVisitorRoutes.get("/widget/visitor/conversations/:id/attachments/:attachmentId", requireVisitor, async (context) => {
  const { env } = context;
  const { db, visitor } = context.var;
  return attachmentResponse(await readVisitorAttachment(env, db, visitor, context.req.param("id"), context.req.param("attachmentId")));
});

widgetVisitorRoutes.post("/widget/visitor/conversations/:id/messages", requireVisitor, jsonBody(replySchema), async (context) => {
  const { env } = context;
  const { db, visitor } = context.var;
  return context.json(await replyToVisitorConversation(env, db, visitor, context.req.param("id"), context.req.valid("json").body, new Date()));
});

widgetVisitorRoutes.post("/widget/visitor/conversations/:id/chat", requireVisitor, async (context) => {
  const { db, visitor, visitorToken: token } = context.var;
  return context.json(await resumeVisitorChat(db, visitor, token, context.req.param("id"), new Date()));
});
