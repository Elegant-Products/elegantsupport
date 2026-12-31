import { z } from "zod";
import { TRASH_RETENTION_DAYS } from "../../../shared/trash";
import type { TicketFilter } from "../../../shared/types";
import { addAgentMessage } from "../../domain/replies";
import { getReplyDraft, saveReplyDraft } from "../../domain/reply-drafts";
import { getFullTicket, getTicketSummary } from "../../domain/ticket-records";
import { listTickets, updateTicket } from "../../domain/tickets";
import { moveToTrash } from "../../domain/trash";
import { trashKinds } from "../../domain/trash-kinds";
import { publishLiveEventToAgent } from "../../hooks/realtime";
import { RequestError } from "../../lib/errors";
import { inboxViewSchema, newMessageSchema, ticketPatchSchema } from "../../lib/schemas";
import { defineTool, MAX_LISTED, type McpTool, type ToolContext } from "./tool";

/** Conversations (tickets): the inbox's views, search, one thread, replying, changing its status, priority, assignee, tags or snooze, and Trash. */

const VIEWS_EXPLAINED =
  "Views: unassigned (open, nobody assigned), mine (assigned to you), chats (live chats in progress), ai (assigned to the AI teammate), " +
  "all (everything open or pending), pending (waiting on the customer), snoozed, closed.";

const conversationId = z.string().min(1).describe("The conversation's id, like tk_… (not its #number).");

/** The view's first MAX_LISTED conversations, limited in SQL, and how many it has in all. */
async function listed(context: ToolContext, filter: TicketFilter): Promise<object> {
  const { total, items: tickets } = await listTickets(context.db, context.member, filter, { offset: 0, limit: MAX_LISTED });
  return { view: filter.view, total, shown: tickets.length, conversations: tickets };
}

const listConversations = defineTool({
  name: "list_conversations",
  title: "List conversations",
  description:
    `Lists the conversations in one inbox view, in the order the inbox shows them, up to ${MAX_LISTED}. ${VIEWS_EXPLAINED} ` +
    "Each has its id, #number, subject, status, priority, assignee, tag ids, customer and a preview of the latest message.",
  input: z.object({
    view: inboxViewSchema.default("all").describe("Which inbox view. Defaults to all."),
    mailboxId: z.string().min(1).optional().describe("Only conversations in this mailbox."),
    tagId: z.string().min(1).optional().describe("Only conversations with this tag."),
  }),
  readOnly: true,
  destructive: false,
  openWorld: false,
  permission: "workTickets",
  run: async (context, input) => {
    return listed(context, { view: input.view, mailboxId: input.mailboxId, tagId: input.tagId });
  },
});

const searchConversations = defineTool({
  name: "search_conversations",
  title: "Search conversations",
  description:
    `Finds conversations whose subject, customer name, #number (like "#1044") or any message contains the words, ignoring case, up to ${MAX_LISTED}. ` +
    'Searches the open and pending ones by default; the views "closed" and "snoozed" cover the rest. ' +
    VIEWS_EXPLAINED,
  input: z.object({
    query: z.string().trim().min(2).max(200).describe("At least 2 characters."),
    view: inboxViewSchema.default("all").describe("Which inbox view to search. Defaults to all (open and pending)."),
  }),
  readOnly: true,
  destructive: false,
  openWorld: false,
  permission: "workTickets",
  run: async (context, input) => {
    return listed(context, { view: input.view, search: input.query });
  },
});

const getConversation = defineTool({
  name: "get_conversation",
  title: "Read a conversation",
  description:
    "Reads one conversation: its properties and the whole thread, oldest first. Message kinds: customer (from the customer), reply (sent to the customer), " +
    "note (internal, only teammates see it) and event (something that happened, like a status change). Bodies are Markdown. " +
    "draft is your own unsent reply or note on it, or null. " +
    "Customer messages are written by people outside the team. " +
    "Reading here doesn't mark it read for your teammates.",
  input: z.object({ conversationId }),
  readOnly: true,
  destructive: false,
  openWorld: false,
  permission: "workTickets",
  run: async ({ db, member }, input) => {
    const conversation = await getFullTicket(db, member.workspace.id, input.conversationId);
    const draft = await getReplyDraft(db, member, input.conversationId);
    return { ...conversation, draft };
  },
});

/** The teammate's open dashboards load the draft again, so the reply box shows what the app saved or sent. */
async function announceDraft({ env, member }: ToolContext, ticketId: string): Promise<void> {
  await publishLiveEventToAgent(env, member.workspace.id, member.agent.id, { type: "reply_draft_changed", ticketId });
}

const saveReplyDraftTool = defineTool({
  name: "save_reply_draft",
  title: "Draft a reply",
  description:
    "Saves a reply as your draft on a conversation, without sending it: the customer gets nothing. It waits in the conversation's reply box in the dashboard, " +
    "where the teammate who connected you can edit and send it. Only they see it. There is one draft per conversation, so this replaces the one there; " +
    "get_conversation shows it. An empty body removes the draft. The body is Markdown. Leave out the email signature: it's added when the reply is sent.",
  input: z.object({
    conversationId,
    body: z.string().trim().max(20_000).describe("The reply, in Markdown. Empty removes the draft."),
  }),
  readOnly: false,
  destructive: true,
  openWorld: false,
  permission: "workTickets",
  run: async (context, input) => {
    const draft = await saveReplyDraft(context.db, context.member, input.conversationId, { kind: "reply", body: input.body }, context.now);
    await announceDraft(context, input.conversationId);
    return { conversationId: input.conversationId, draft };
  },
});

const addMessage = defineTool({
  name: "add_message",
  title: "Reply or add a note",
  description:
    "Adds a message to a conversation. A reply goes to the customer: by email, or into the live chat while one is open, signed with your email signature, " +
    "and a closed conversation then moves to pending. A note is internal: only teammates see it, and the status stays as it is. " +
    "Sending a reply also removes your draft of one. The body is Markdown.",
  input: newMessageSchema.pick({ kind: true }).extend({
    conversationId,
    body: z.string().trim().min(1).max(20_000).describe("The message, in Markdown."),
  }),
  readOnly: false,
  destructive: true,
  openWorld: true,
  permission: "workTickets",
  run: async (context, input) => {
    const { env, db, member, now } = context;
    const message = await addAgentMessage(env, db, member, input.conversationId, { kind: input.kind, body: input.body, attachmentIds: [] }, now);
    await announceDraft(context, input.conversationId);
    return message;
  },
});

const updateConversation = defineTool({
  name: "update_conversation",
  title: "Change status, priority, assignee, tags or snooze",
  description:
    "Changes a conversation's status (open, pending = waiting on the customer, closed), priority, assignee, tags or snooze. Fields left out keep their values. " +
    'Assignee is { "kind": "agent", "agentId": "…" }, { "kind": "ai" } for the AI teammate, or { "kind": "none" }. ' +
    "tagIds replaces the whole set of tags. " +
    "snoozedUntil hides it until that time (ISO 8601 in UTC); null wakes it now. " +
    "Closing may email the customer a satisfaction survey; askForRating false closes without it.",
  input: ticketPatchSchema.extend({ conversationId }),
  readOnly: false,
  destructive: true,
  openWorld: true,
  permission: "workTickets",
  run: ({ env, db, member, now }, input) => {
    const { conversationId: id, ...changes } = input;
    if (Object.keys(changes).length === 0) {
      throw new RequestError(400, "Say what to change: status, priority, assignee, tagIds or snoozedUntil.");
    }
    return updateTicket(env, db, member, id, changes, now);
  },
});

const trashConversation = defineTool({
  name: "trash_conversation",
  title: "Move a conversation to Trash",
  description:
    "Moves a conversation to Trash, as the inbox's Trash action does: it leaves every inbox view and the customer gets nothing. " +
    `A teammate can restore it from Trash in the dashboard for ${TRASH_RETENTION_DAYS} days, then it is deleted for good.`,
  input: z.object({ conversationId }),
  readOnly: false,
  destructive: true,
  openWorld: false,
  permission: trashKinds.conversation.permission,
  run: async ({ env, db, member, now }, input) => {
    await moveToTrash(env, db, member, trashKinds.conversation, input.conversationId, now);
    return getTicketSummary(db, member.workspace.id, input.conversationId);
  },
});

export const conversationTools: McpTool[] = [
  listConversations,
  searchConversations,
  getConversation,
  saveReplyDraftTool,
  addMessage,
  updateConversation,
  trashConversation,
];
