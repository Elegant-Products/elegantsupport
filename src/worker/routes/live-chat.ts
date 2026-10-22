import { Hono } from "hono";
import { requirePermission } from "../auth/middleware";
import { acceptChat, endChatByAgent } from "../domain/live-chat";
import type { AppEnv } from "../env";

/** Live chat from the dashboard: joining a waiting chat and ending one. */
export const liveChatRoutes = new Hono<AppEnv>();

const canWorkTickets = requirePermission("workTickets");

liveChatRoutes.post("/tickets/:ticketId/chat/accept", canWorkTickets, async (context) => {
  const { env, var: vars } = context;
  return context.json(await acceptChat(env, vars.db, vars.member, context.req.param("ticketId"), new Date()));
});

liveChatRoutes.post("/tickets/:ticketId/chat/end", canWorkTickets, async (context) => {
  const { env, var: vars } = context;
  return context.json(await endChatByAgent(env, vars.db, vars.member, context.req.param("ticketId"), new Date()));
});
