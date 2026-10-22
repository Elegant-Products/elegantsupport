import type {
  Agent,
  Customer,
  KbArticle,
  KbCategory,
  Message,
  MessageSearchHit,
  SavedReply,
  SavedReplySearchHit,
  SearchHit,
  SearchResults,
  Ticket,
  TicketSearchHit,
} from "../../../shared/types";
import { excerptAround, plainText, SEARCH_MIN_LENGTH, SEARCH_RESULTS_PER_GROUP } from "../../../shared/search";

/**
 * The mock's search: case-insensitive, newest first, with the limits in
 * shared/search.ts. The Worker does the same in SQL (worker/domain/search.ts).
 */

interface SearchableData {
  tickets: Ticket[];
  customers: Customer[];
  kbArticles: KbArticle[];
  kbCategories: KbCategory[];
  savedReplies: SavedReply[];
  agents: Agent[];
}

function emptySearchResults(): SearchResults {
  return { tickets: [], messages: [], customers: [], articles: [], savedReplies: [], agents: [] };
}

export function searchEverything(data: SearchableData, query: string): SearchResults {
  const needle = query.trim().toLowerCase();
  if (needle.length < SEARCH_MIN_LENGTH) {
    return emptySearchResults();
  }
  return {
    tickets: searchTickets(data.tickets, needle),
    messages: searchMessages(data.tickets, needle),
    customers: searchCustomers(data.customers, needle),
    articles: searchArticles(data.kbArticles, data.kbCategories, needle),
    savedReplies: searchSavedReplies(data.savedReplies, needle),
    agents: searchAgents(data.agents, needle),
  };
}

function contains(text: string, needle: string): boolean {
  return text.toLowerCase().includes(needle);
}

/** Turns items into hits in order, skipping the ones `toHit` gives null for, and stops at five. */
function firstHits<Item, Hit>(items: Item[], toHit: (item: Item) => Hit | null): Hit[] {
  const hits: Hit[] = [];
  for (const item of items) {
    const hit = toHit(item);
    if (hit !== null) {
      hits.push(hit);
    }
    if (hits.length === SEARCH_RESULTS_PER_GROUP) {
      break;
    }
  }
  return hits;
}

function searchTickets(tickets: Ticket[], needle: string): TicketSearchHit[] {
  const sorted = [...tickets].sort((a, b) => b.lastMessageAt.localeCompare(a.lastMessageAt));
  return firstHits(sorted, (ticket) => {
    const matchingMessage = ticket.messages.find((message) => contains(message.body, needle));
    const matchesTicket = contains(ticket.subject, needle) || contains(ticket.customerName, needle);
    if (!matchesTicket && !matchingMessage) {
      return null;
    }
    const excerptSource = matchingMessage ? matchingMessage.body : ticket.preview;
    return {
      id: ticket.id,
      title: ticket.subject,
      excerpt: excerptAround(excerptSource, needle),
      subtitle: ticket.customerName,
      number: ticket.number,
      status: ticket.status,
      snoozedUntil: ticket.snoozedUntil,
    };
  });
}

function searchMessages(tickets: Ticket[], needle: string): MessageSearchHit[] {
  const matches: Array<{ ticket: Ticket; message: Message }> = [];
  for (const ticket of tickets) {
    for (const message of ticket.messages) {
      if (contains(message.body, needle)) {
        matches.push({ ticket, message });
      }
    }
  }
  matches.sort((a, b) => b.message.createdAt.localeCompare(a.message.createdAt));

  const hits: MessageSearchHit[] = [];
  for (const { ticket, message } of matches.slice(0, SEARCH_RESULTS_PER_GROUP)) {
    hits.push({
      id: message.id,
      title: ticket.subject,
      excerpt: excerptAround(message.body, needle),
      subtitle: message.authorName,
      ticketId: ticket.id,
      ticketNumber: ticket.number,
      ticketStatus: ticket.status,
      ticketSnoozedUntil: ticket.snoozedUntil,
    });
  }
  return hits;
}

function searchCustomers(customers: Customer[], needle: string): SearchHit[] {
  const sorted = [...customers].sort((a, b) => (b.lastSeenAt ?? b.createdAt).localeCompare(a.lastSeenAt ?? a.createdAt));
  return firstHits(sorted, (customer) => {
    const company = customer.company ?? "";
    if (!contains(customer.name, needle) && !contains(customer.email, needle) && !contains(company, needle)) {
      return null;
    }
    const subtitle = company === "" ? customer.email : `${customer.email} · ${company}`;
    return { id: customer.id, title: customer.name, subtitle };
  });
}

function searchArticles(articles: KbArticle[], categories: KbCategory[], needle: string): SearchHit[] {
  const sorted = [...articles].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  return firstHits(sorted, (article) => {
    const body = plainText(article.body);
    if (!contains(article.title, needle) && !contains(body, needle)) {
      return null;
    }
    const category = categories.find((item) => item.id === article.categoryId);
    return { id: article.id, title: article.title, excerpt: excerptAround(body, needle), subtitle: category?.name };
  });
}

function searchSavedReplies(savedReplies: SavedReply[], needle: string): SavedReplySearchHit[] {
  const sorted = [...savedReplies].sort((a, b) => b.usageCount - a.usageCount);
  return firstHits(sorted, (reply) => {
    if (!contains(reply.name, needle) && !contains(reply.body, needle)) {
      return null;
    }
    return { id: reply.id, title: reply.name, excerpt: excerptAround(reply.body, needle), body: reply.body };
  });
}

function searchAgents(agents: Agent[], needle: string): SearchHit[] {
  const sorted = [...agents].sort((a, b) => a.name.localeCompare(b.name));
  return firstHits(sorted, (agent) => {
    if (!contains(agent.name, needle) && !contains(agent.email, needle)) {
      return null;
    }
    return { id: agent.id, title: agent.name, subtitle: agent.email };
  });
}
