import { Hono } from "hono";
import { draftAiReply } from "../ai/draft-reply";
import { requirePermission } from "../auth/middleware";
import type { AppEnv } from "../env";
import { appUrlOf } from "../lib/app-url";

/** The AI teammate in the dashboard: drafting a reply in the composer. */
export const aiRoutes = new Hono<AppEnv>();

aiRoutes.post("/tickets/:ticketId/ai-draft", requirePermission("workTickets"), async (context) => {
  const ticketId = context.req.param("ticketId");
  return context.json(await draftAiReply(context.env, context.var.db, context.var.member, ticketId, appUrlOf(context), new Date()));
});
