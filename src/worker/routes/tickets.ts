import { Hono } from "hono";
import { z } from "zod";
import type { BulkTicketChange, NewConversationInput, TicketFilter } from "../../shared/types";
import { MAX_BULK_TICKETS_PER_REQUEST } from "../../shared/bulk";
import { requirePermission, requireSession } from "../auth/middleware";
import { bulkUpdateTickets } from "../domain/bulk";
import { startConversation } from "../domain/conversations";
import { mergeTicket } from "../domain/merge";
import { addAgentMessage } from "../domain/replies";
import { getReplyDraft, listDraftTicketIds, saveReplyDraft } from "../domain/reply-drafts";
import { getInboxCounts, getUnreadByWorkspace, listTickets, openTicket, updateTicket } from "../domain/tickets";
import type { AppEnv } from "../env";
import {
  assigneeSchema,
  attachmentIdsSchema,
  inboxViewSchema,
  newMessageSchema,
  replyDraftSchema,
  tagIdsSchema,
  ticketPatchSchema,
  ticketStatusSchema,
} from "../lib/schemas";
import { jsonBody, queryParams } from "../lib/validation";
import { dashboardPage } from "../../shared/pages";

/** The inbox: lists by view, the views' counts, one ticket, changing tickets, their messages, merging, and new conversations. */
export const ticketRoutes = new Hono<AppEnv>();

const canWorkTickets = requirePermission("workTickets");

const ticketFilterSchema = z.object({
  view: inboxViewSchema,
  mailboxId: z.string().optional(),
  tagId: z.string().optional(),
  search: z.string().optional(),
}) satisfies z.ZodType<TicketFilter>;

/** One page of a view: `offset` says where it starts, and every page holds LIST_PAGE_SIZE tickets. */
const ticketListSchema = ticketFilterSchema.extend({ offset: z.coerce.number().int().min(0).default(0) });

ticketRoutes.get("/tickets", canWorkTickets, queryParams(ticketListSchema), async (context) => {
  const { offset, ...filter } = context.req.valid("query");
  return context.json(await listTickets(context.var.db, context.var.member, filter, dashboardPage(offset)));
});

ticketRoutes.get("/inbox/counts", canWorkTickets, async (context) => {
  return context.json(await getInboxCounts(context.var.db, context.var.member));
});

/** Reads every workspace the person belongs to, so it takes their session and never an API key, which is for one workspace. */
ticketRoutes.get("/inbox/unread-by-workspace", requireSession, async (context) => {
  return context.json(await getUnreadByWorkspace(context.var.db, context.var.member.agent.userId));
});

/** The ids of the tickets the signed-in teammate has a draft on. */
ticketRoutes.get("/inbox/drafts", canWorkTickets, async (context) => {
  return context.json(await listDraftTicketIds(context.var.db, context.var.member));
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
  z.object({ kind: z.literal("status"), status: ticketStatusSchema, askForRating: z.boolean().optional() }),
  z.object({ kind: z.literal("priority"), priority: z.enum(["low", "normal", "high", "urgent"]) }),
  z.object({ kind: z.literal("addTag"), tagId: z.string().min(1) }),
  z.object({ kind: z.literal("removeTag"), tagId: z.string().min(1) }),
  z.object({ kind: z.literal("trash") }),
  z.object({ kind: z.literal("restore") }),
]) satisfies z.ZodType<BulkTicketChange>;

const bulkSchema = z.object({
  ticketIds: z.array(z.string().min(1)).min(1).max(MAX_BULK_TICKETS_PER_REQUEST),
  change: bulkChangeSchema,
});

const mergeSchema = z.object({ targetId: z.string().min(1) });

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
  tagIds: tagIdsSchema,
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

/** The signed-in teammate's own unsent reply or note on the ticket, or null. */
ticketRoutes.get("/tickets/:ticketId/draft", canWorkTickets, async (context) => {
  return context.json(await getReplyDraft(context.var.db, context.var.member, context.req.param("ticketId")));
});

ticketRoutes.put("/tickets/:ticketId/draft", canWorkTickets, jsonBody(replyDraftSchema), async (context) => {
  const ticketId = context.req.param("ticketId");
  return context.json(await saveReplyDraft(context.var.db, context.var.member, ticketId, context.req.valid("json"), new Date()));
});

ticketRoutes.post("/tickets", canWorkTickets, jsonBody(newConversationSchema), async (context) => {
  const input = context.req.valid("json");
  return context.json(await startConversation(context.env, context.var.db, context.var.member, input, new Date()), 201);
});
