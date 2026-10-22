import { Hono } from "hono";
import { z } from "zod";
import { requirePermission } from "../auth/middleware";
import type { AppEnv } from "../env";
import { jsonBody } from "../lib/validation";
import { relayAsEventStream } from "../realtime/event-stream";

/**
 * The dashboard's live side: one Server-Sent Events stream per open dashboard
 * (live events and presence), and presence reports. Both go to the workspace's
 * Durable Object; presence never touches D1.
 */
export const liveRoutes = new Hono<AppEnv>();

/** Where replay starts: the browser's Last-Event-ID on an automatic reconnect, or ?after= when it reconnects by itself. */
function lastSeenEvent(header: string | undefined, query: string | undefined): string | null {
  const value = header ?? query;
  if (value === undefined || !/^\d+$/.test(value)) {
    return null;
  }
  return value;
}

liveRoutes.get("/live/events", async (context) => {
  const member = context.var.member;
  const connect = new URL("https://realtime/agent");
  connect.searchParams.set("agentId", member.agent.id);
  const after = lastSeenEvent(context.req.header("Last-Event-ID"), context.req.query("after"));
  if (after !== null) {
    connect.searchParams.set("after", after);
  }
  return relayAsEventStream(context.env.REALTIME.getByName(member.workspace.id), connect.toString());
});

const presenceSchema = z.object({
  ticketId: z.string().min(1).max(64),
  activity: z.enum(["viewing", "replying"]).nullable(),
});

liveRoutes.post("/live/presence", requirePermission("workTickets"), jsonBody(presenceSchema), async (context) => {
  const member = context.var.member;
  const { ticketId, activity } = context.req.valid("json");
  await context.env.REALTIME.getByName(member.workspace.id).reportPresence(member.agent.id, member.agent.name, ticketId, activity);
  return context.body(null, 204);
});
