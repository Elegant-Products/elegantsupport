import { MAX_BULK_TICKETS_PER_REQUEST } from "../../../shared/bulk";
import type {
  AiDraft,
  BulkTicketChange,
  BulkTicketResult,
  Id,
  InboxCounts,
  Mailbox,
  Message,
  ReplyDraft,
  SavedReply,
  SearchResults,
  Tag,
  Ticket,
  TicketSummary,
  WorkspaceUnread,
} from "../../../shared/types";
import type { ApiClient } from "../client";
import { queryString, requestJson } from "./request";
import type { ListPage } from "../../../shared/pages";

/** A big selection goes in several requests, MAX_BULK_TICKETS_PER_REQUEST tickets each, and their results are put together. */
async function bulkUpdateTickets(ticketIds: Id[], change: BulkTicketChange): Promise<BulkTicketResult> {
  const result: BulkTicketResult = { updated: [], failed: [] };
  for (let start = 0; start < ticketIds.length; start += MAX_BULK_TICKETS_PER_REQUEST) {
    const part = ticketIds.slice(start, start + MAX_BULK_TICKETS_PER_REQUEST);
    const partResult = await requestJson<BulkTicketResult>("POST", "/tickets/bulk", { ticketIds: part, change });
    result.updated.push(...partResult.updated);
    result.failed.push(...partResult.failed);
  }
  return result;
}

/** The inbox: tickets, their threads, live chat, mailboxes, tags, saved replies and search. */
export const inboxApi: Pick<
  ApiClient,
  | "getInboxCounts"
  | "getUnreadByWorkspace"
  | "listTickets"
  | "getTicket"
  | "updateTicket"
  | "mergeTicket"
  | "bulkUpdateTickets"
  | "addMessage"
  | "listDraftTicketIds"
  | "getReplyDraft"
  | "saveReplyDraft"
  | "draftAiReply"
  | "startConversation"
  | "acceptChat"
  | "endChat"
  | "listMailboxes"
  | "createMailbox"
  | "listTags"
  | "createTag"
  | "listSavedReplies"
  | "saveSavedReply"
  | "search"
> = {
  getInboxCounts: () => requestJson<InboxCounts>("GET", "/inbox/counts"),
  getUnreadByWorkspace: () => requestJson<WorkspaceUnread[]>("GET", "/inbox/unread-by-workspace"),
  listTickets: (filter, offset) =>
    requestJson<ListPage<TicketSummary>>(
      "GET",
      `/tickets${queryString({ view: filter.view, mailboxId: filter.mailboxId, tagId: filter.tagId, search: filter.search, offset: String(offset) })}`,
    ),
  getTicket: (ticketId) => requestJson<Ticket>("GET", `/tickets/${encodeURIComponent(ticketId)}`),
  updateTicket: (ticketId, patch) => requestJson<Ticket>("PATCH", `/tickets/${encodeURIComponent(ticketId)}`, patch),
  mergeTicket: (sourceId, targetId) => requestJson<Ticket>("POST", `/tickets/${encodeURIComponent(sourceId)}/merge`, { targetId }),
  bulkUpdateTickets,
  addMessage: (ticketId, input) => requestJson<Message>("POST", `/tickets/${encodeURIComponent(ticketId)}/messages`, input),
  listDraftTicketIds: () => requestJson<Id[]>("GET", "/inbox/drafts"),
  getReplyDraft: (ticketId) => requestJson<ReplyDraft | null>("GET", `/tickets/${encodeURIComponent(ticketId)}/draft`),
  saveReplyDraft: (ticketId, draft) => requestJson<ReplyDraft | null>("PUT", `/tickets/${encodeURIComponent(ticketId)}/draft`, draft),
  draftAiReply: async (ticketId) => {
    const result = await requestJson<AiDraft>("POST", `/tickets/${encodeURIComponent(ticketId)}/ai-draft`, {});
    return result.draft;
  },
  startConversation: (input) => requestJson<Ticket>("POST", "/tickets", input),
  acceptChat: (ticketId) => requestJson<Ticket>("POST", `/tickets/${encodeURIComponent(ticketId)}/chat/accept`, {}),
  endChat: (ticketId) => requestJson<Ticket>("POST", `/tickets/${encodeURIComponent(ticketId)}/chat/end`, {}),
  listMailboxes: () => requestJson<Mailbox[]>("GET", "/mailboxes"),
  createMailbox: (input) => requestJson<Mailbox>("POST", "/mailboxes", input),
  listTags: () => requestJson<Tag[]>("GET", "/tags"),
  createTag: (input) => requestJson<Tag>("POST", "/tags", input),
  listSavedReplies: () => requestJson<SavedReply[]>("GET", "/saved-replies"),
  saveSavedReply: ({ id, name, body }) => {
    if (id) {
      return requestJson<SavedReply>("PUT", `/saved-replies/${encodeURIComponent(id)}`, { name, body });
    }
    return requestJson<SavedReply>("POST", "/saved-replies", { name, body });
  },
  search: (query) => requestJson<SearchResults>("GET", `/search${queryString({ q: query })}`),
};
