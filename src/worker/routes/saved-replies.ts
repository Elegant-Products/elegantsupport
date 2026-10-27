import { Hono } from "hono";
import { z } from "zod";
import { requirePermission } from "../auth/middleware";
import { listSavedReplies, saveSavedReply } from "../domain/saved-replies";
import type { AppEnv } from "../env";
import { publishLiveEvent } from "../hooks/realtime";
import { jsonBody } from "../lib/validation";

/** Saved replies the team shares. They go to Trash through /trash. */
export const savedReplyRoutes = new Hono<AppEnv>();

const canWorkTickets = requirePermission("workTickets");

const SAVED_REPLY_NAME_MAX_LENGTH = 60;

const savedReplySchema = z.object({
  name: z.string().trim().min(1).max(SAVED_REPLY_NAME_MAX_LENGTH),
  body: z.string().trim().min(1),
});

savedReplyRoutes.get("/saved-replies", canWorkTickets, async (context) => {
  return context.json(await listSavedReplies(context.var.db, context.var.member.workspace.id));
});

/** Other open dashboards refresh their saved replies. */
async function announceSavedReplies(env: Env, workspaceId: string): Promise<void> {
  await publishLiveEvent(env, workspaceId, { type: "records_changed", records: "savedReplies" });
}

savedReplyRoutes.post("/saved-replies", canWorkTickets, jsonBody(savedReplySchema), async (context) => {
  const savedReply = await saveSavedReply(context.var.db, context.var.member, context.req.valid("json"), new Date());
  await announceSavedReplies(context.env, context.var.member.workspace.id);
  return context.json(savedReply, 201);
});

savedReplyRoutes.put("/saved-replies/:savedReplyId", canWorkTickets, jsonBody(savedReplySchema), async (context) => {
  const input = { id: context.req.param("savedReplyId"), ...context.req.valid("json") };
  const savedReply = await saveSavedReply(context.var.db, context.var.member, input, new Date());
  await announceSavedReplies(context.env, context.var.member.workspace.id);
  return context.json(savedReply);
});
