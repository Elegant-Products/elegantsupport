import type { AiDraft, BulkTicketResult, InboxCounts, Mailbox, Message, SavedReply, SearchResults, Tag, Ticket, TicketSummary } from "../../../shared/types";
import type { ApiClient } from "../client";
import { queryString, requestJson } from "./request";

/** The inbox: tickets, their threads, live chat, mailboxes, tags, saved replies and search. */
export const inboxApi: Pick<
  ApiClient,
  | "getInboxCounts"
  | "listTickets"
  | "getTicket"
  | "updateTicket"
  | "mergeTicket"
  | "bulkUpdateTickets"
  | "addMessage"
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
  listTickets: (filter) =>
    requestJson<TicketSummary[]>(
      "GET",
      `/tickets${queryString({ view: filter.view, mailboxId: filter.mailboxId, tagId: filter.tagId, search: filter.search })}`,
    ),
  getTicket: (ticketId) => requestJson<Ticket>("GET", `/tickets/${encodeURIComponent(ticketId)}`),
  updateTicket: (ticketId, patch) => requestJson<Ticket>("PATCH", `/tickets/${encodeURIComponent(ticketId)}`, patch),
  mergeTicket: (sourceId, targetId) => requestJson<Ticket>("POST", `/tickets/${encodeURIComponent(sourceId)}/merge`, { targetId }),
  bulkUpdateTickets: (ticketIds, change) => requestJson<BulkTicketResult>("POST", "/tickets/bulk", { ticketIds, change }),
  addMessage: (ticketId, input) => requestJson<Message>("POST", `/tickets/${encodeURIComponent(ticketId)}/messages`, input),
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
