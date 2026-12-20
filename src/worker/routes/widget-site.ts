import { Hono, type Context } from "hono";
import { z } from "zod";
import type { WidgetContactMessage } from "../../shared/types";
import { contactSendAllowed } from "../domain/contact-form";
import type { WidgetCaller } from "../domain/widget-access";
import { getWidgetArticle, getWidgetConfig, sendWidgetContactMessage, suggestWidgetArticles } from "../domain/widget-site";
import type { AppEnv } from "../env";
import { RequestError } from "../lib/errors";
import { turnstileTokenSchema, visitorTokenSchema } from "../lib/schemas";
import { jsonBody, queryParams } from "../lib/validation";

/**
 * widget.js on a customer's website: its config, article suggestions, an article,
 * and the contact form. Public, like the live chat (widget-chat.ts): the embed key
 * names the widget, and the page's Origin must be one of its allowed websites.
 * create-worker.ts opens CORS for /api/widget/* only. Sending the contact form is rate
 * limited per IP address.
 */
export const widgetSiteRoutes = new Hono<AppEnv>();

const keySchema = z.object({ key: z.string().min(1).max(100) });
const suggestionsSchema = keySchema.extend({ q: z.string().max(200).default("") });

const contactSchema = z.object({
  embedKey: z.string().min(1).max(100),
  name: z.string().max(200),
  email: z.string().max(320),
  subject: z.string().max(200),
  message: z.string().max(20_000),
  website: z.string().max(200),
  turnstileToken: turnstileTokenSchema,
  visitorToken: visitorTokenSchema,
}) satisfies z.ZodType<WidgetContactMessage>;

function callerOf(context: Context, embedKey: string): WidgetCaller {
  return { embedKey, origin: context.req.header("Origin"), appOrigin: new URL(context.req.url).origin, ip: context.req.header("CF-Connecting-IP") };
}

widgetSiteRoutes.get("/widget/config", queryParams(keySchema), async (context) => {
  const { key } = context.req.valid("query");
  return context.json(await getWidgetConfig(context.env, context.var.db, callerOf(context, key), new Date()));
});

widgetSiteRoutes.get("/widget/articles", queryParams(suggestionsSchema), async (context) => {
  const { key, q } = context.req.valid("query");
  return context.json(await suggestWidgetArticles(context.var.db, callerOf(context, key), q, new Date()));
});

widgetSiteRoutes.get("/widget/articles/:id", queryParams(keySchema), async (context) => {
  const { key } = context.req.valid("query");
  return context.json(await getWidgetArticle(context.var.db, callerOf(context, key), context.req.param("id"), new Date()));
});

widgetSiteRoutes.post("/widget/conversations", jsonBody(contactSchema), async (context) => {
  if (!(await contactSendAllowed(context.env, context.req.header("CF-Connecting-IP")))) {
    throw new RequestError(429, "That's a lot of messages at once. Wait a minute and try again.");
  }
  const message = context.req.valid("json");
  return context.json(await sendWidgetContactMessage(context.env, context.var.db, callerOf(context, message.embedKey), message, new Date()));
});
