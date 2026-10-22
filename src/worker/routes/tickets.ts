import { Hono } from "hono";
import { z } from "zod";
import type { BulkTicketChange, NewConversationInput, NewMessageInput, TicketFilter, TicketPatch } from "../../shared/types";
import { requirePermission } from "../auth/middleware";
import { bulkUpdateTickets } from "../domain/bulk";
import { startConversation } from "../domain/conversations";
import { mergeTicket } from "../domain/merge";
import { addAgentMessage } from "../domain/replies";
import { getInboxCounts, listTickets, openTicket, updateTicket } from "../domain/tickets";
import type { AppEnv } from "../env";
import { jsonBody, queryParams } from "../lib/validation";

/** The inbox: lists by view, the views' counts, one ticket, changing tickets, their messages, merging, and new conversations. */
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

const ticketStatusSchema = z.enum(["open", "pending", "closed"]);

const ticketPatchSchema = z.object({
  status: ticketStatusSchema.optional(),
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
  return context.json(await updateTicket(context.env, context.var.db, context.var.member, ticketId, patch, new Date()));
});

// ---------- Bulk changes, merging, messages and new conversations ----------

const bulkChangeSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("assign"), assignee: assigneeSchema }),
  z.object({ kind: z.literal("status"), status: ticketStatusSchema }),
  z.object({ kind: z.literal("priority"), priority: z.enum(["low", "normal", "high", "urgent"]) }),
  z.object({ kind: z.literal("addTag"), tagId: z.string().min(1) }),
  z.object({ kind: z.literal("removeTag"), tagId: z.string().min(1) }),
  z.object({ kind: z.literal("trash") }),
  z.object({ kind: z.literal("restore") }),
]) satisfies z.ZodType<BulkTicketChange>;

const MAX_BULK_TICKETS = 200;

const bulkSchema = z.object({
  ticketIds: z.array(z.string().min(1)).min(1).max(MAX_BULK_TICKETS),
  change: bulkChangeSchema,
});

const mergeSchema = z.object({ targetId: z.string().min(1) });

const attachmentIdsSchema = z.array(z.string().min(1));

const newMessageSchema = z.object({
  kind: z.enum(["reply", "note"]),
  body: z.string(),
  attachmentIds: attachmentIdsSchema,
}) satisfies z.ZodType<NewMessageInput>;

const recipientSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("customer"), customerId: z.string().min(1) }),
  z.object({ kind: z.literal("email"), email: z.string() }),
]);

const newConversationSchema = z.object({
  to: recipientSchema,
  mailboxId: z.string().min(1),
  subject: z.string(),
  body: z.string(),
  attachmentIds: attachmentIdsSchema,
  status: ticketStatusSchema,
  assignee: assigneeSchema,
  tagIds: z.array(z.string().min(1)),
}) satisfies z.ZodType<NewConversationInput>;

ticketRoutes.post("/tickets/bulk", canWorkTickets, jsonBody(bulkSchema), async (context) => {
  const { ticketIds, change } = context.req.valid("json");
  return context.json(await bulkUpdateTickets(context.env, context.var.db, context.var.member, ticketIds, change, new Date()));
});

ticketRoutes.post("/tickets/:ticketId/merge", canWorkTickets, jsonBody(mergeSchema), async (context) => {
  const sourceId = context.req.param("ticketId");
  const { targetId } = context.req.valid("json");
  return context.json(await mergeTicket(context.env, context.var.db, context.var.member, sourceId, targetId, new Date()));
});

ticketRoutes.post("/tickets/:ticketId/messages", canWorkTickets, jsonBody(newMessageSchema), async (context) => {
  const ticketId = context.req.param("ticketId");
  const input = context.req.valid("json");
  return context.json(await addAgentMessage(context.env, context.var.db, context.var.member, ticketId, input, new Date()), 201);
});

ticketRoutes.post("/tickets", canWorkTickets, jsonBody(newConversationSchema), async (context) => {
  const input = context.req.valid("json");
  return context.json(await startConversation(context.env, context.var.db, context.var.member, input, new Date()), 201);
});
