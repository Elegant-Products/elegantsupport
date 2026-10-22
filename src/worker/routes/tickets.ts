import { Hono } from "hono";
import { z } from "zod";
import type { TicketFilter, TicketPatch } from "../../shared/types";
import { requirePermission } from "../auth/middleware";
import { getInboxCounts, listTickets, openTicket, updateTicket } from "../domain/tickets";
import type { AppEnv } from "../env";
import { jsonBody, queryParams } from "../lib/validation";

/** The inbox: lists by view, the views' counts, one ticket, and changing it. */
export const ticketRoutes = new Hono<AppEnv>();

const canWorkTickets = requirePermission("workTickets");

const ticketFilterSchema = z.object({
  view: z.enum(["unassigned", "chats", "mine", "ai", "all", "pending", "snoozed", "closed"]),
  mailboxId: z.string().optional(),
  tagId: z.string().optional(),
  search: z.string().optional(),
}) satisfies z.ZodType<TicketFilter>;

const assigneeSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("agent"), agentId: z.string().min(1) }),
  z.object({ kind: z.literal("ai") }),
  z.object({ kind: z.literal("none") }),
]);

const ticketPatchSchema = z.object({
  status: z.enum(["open", "pending", "closed"]).optional(),
  priority: z.enum(["low", "normal", "high", "urgent"]).optional(),
  assignee: assigneeSchema.optional(),
  tagIds: z.array(z.string().min(1)).optional(),
  snoozedUntil: z.iso.datetime().nullable().optional(),
}) satisfies z.ZodType<TicketPatch>;

ticketRoutes.get("/tickets", canWorkTickets, queryParams(ticketFilterSchema), async (context) => {
  return context.json(await listTickets(context.var.db, context.var.member, context.req.valid("query")));
});

ticketRoutes.get("/inbox/counts", canWorkTickets, async (context) => {
  return context.json(await getInboxCounts(context.var.db, context.var.member));
});

ticketRoutes.get("/tickets/:ticketId", canWorkTickets, async (context) => {
  return context.json(await openTicket(context.var.db, context.var.member, context.req.param("ticketId")));
});

ticketRoutes.patch("/tickets/:ticketId", canWorkTickets, jsonBody(ticketPatchSchema), async (context) => {
  const ticketId = context.req.param("ticketId");
  const patch = context.req.valid("json");
  return context.json(await updateTicket(context.var.db, context.var.member, ticketId, patch, new Date()));
});
