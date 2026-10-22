import type { InboxCounts, Message, Ticket, TicketSummary } from "../../../shared/types";
import type { ApiClient } from "../client";
import { notBuilt } from "./not-built";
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
  bulkUpdateTickets: () => notBuilt("bulkUpdateTickets"),
  addMessage: (ticketId, input) => requestJson<Message>("POST", `/tickets/${encodeURIComponent(ticketId)}/messages`, input),
  draftAiReply: () => notBuilt("draftAiReply"),
  startConversation: (input) => requestJson<Ticket>("POST", "/tickets", input),
  acceptChat: () => notBuilt("acceptChat"),
  endChat: () => notBuilt("endChat"),
  listMailboxes: () => notBuilt("listMailboxes"),
  createMailbox: () => notBuilt("createMailbox"),
  listTags: () => notBuilt("listTags"),
  createTag: () => notBuilt("createTag"),
  listSavedReplies: () => notBuilt("listSavedReplies"),
  saveSavedReply: () => notBuilt("saveSavedReply"),
  search: () => notBuilt("search"),
};
