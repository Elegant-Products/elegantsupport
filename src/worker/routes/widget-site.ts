import { Hono } from "hono";
import { z } from "zod";
import { contactSendAllowed } from "../domain/contact-form";
import { widgetCaller } from "../lib/widget-caller";
import { getWidgetArticle, getWidgetConfig, listWidgetCollections, sendWidgetContactMessage, suggestWidgetArticles } from "../domain/widget-site";
import { recordWidgetSite } from "../domain/widget-sites";
import type { AppEnv } from "../env";
import { tooManyAtOnce } from "../lib/errors";
import { widgetContactSchema } from "../lib/schemas";
import { jsonBody, queryParams } from "../lib/validation";

/**
 * widget.js on a customer's website: its config, the help centre's collections, article
 * suggestions, an article, and the contact form. Public, like the live chat (widget-chat.ts): the embed key
 * names the widget, and the page's Origin must be one of its allowed websites.
 * create-worker.ts opens CORS for /api/widget/* only. Sending the contact form is rate
 * limited per IP address.
 */
export const widgetSiteRoutes = new Hono<AppEnv>();

const keySchema = z.object({ key: z.string().min(1).max(100) });
const suggestionsSchema = keySchema.extend({ q: z.string().max(200).default("") });

widgetSiteRoutes.get("/widget/config", queryParams(keySchema), async (context) => {
  const { key } = context.req.valid("query");
  const db = context.var.db;
  const caller = widgetCaller(context, key);
  const now = new Date();
  // After the answer, so the widget never waits for it. A website that isn't allowed is noted too: setup offers to allow it.
  const recorded = recordWidgetSite(db, caller, now).catch((error: unknown) => {
    console.error("Recording the widget's website failed", error);
  });
  context.executionCtx.waitUntil(recorded);
  return context.json(await getWidgetConfig(context.env, db, caller, now));
});

widgetSiteRoutes.get("/widget/collections", queryParams(keySchema), async (context) => {
  const { key } = context.req.valid("query");
  return context.json(await listWidgetCollections(context.var.db, widgetCaller(context, key), new Date()));
});

widgetSiteRoutes.get("/widget/articles", queryParams(suggestionsSchema), async (context) => {
  const { key, q } = context.req.valid("query");
  return context.json(await suggestWidgetArticles(context.var.db, widgetCaller(context, key), q, new Date()));
});

widgetSiteRoutes.get("/widget/articles/:id", queryParams(keySchema), async (context) => {
  const { key } = context.req.valid("query");
  return context.json(await getWidgetArticle(context.var.db, widgetCaller(context, key), context.req.param("id"), new Date()));
});

widgetSiteRoutes.post("/widget/conversations", jsonBody(widgetContactSchema), async (context) => {
  if (!(await contactSendAllowed(context.env, context.req.header("CF-Connecting-IP")))) {
    throw tooManyAtOnce("messages");
  }
  const message = context.req.valid("json");
  return context.json(await sendWidgetContactMessage(context.env, context.var.db, widgetCaller(context, message.embedKey), message, new Date()));
});
