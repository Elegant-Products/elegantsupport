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

/**
 * The mock's search: case-insensitive, at least 2 characters, newest first,
 * at most five results in each group. The Worker will do the same with D1's
 * full-text index.
 */

const MAX_PER_GROUP = 5;
const EXCERPT_LENGTH = 120;

interface SearchableData {
  tickets: Ticket[];
  customers: Customer[];
  kbArticles: KbArticle[];
  kbCategories: KbCategory[];
  savedReplies: SavedReply[];
  agents: Agent[];
}

export function emptySearchResults(): SearchResults {
  return { tickets: [], messages: [], customers: [], articles: [], savedReplies: [], agents: [] };
}

export function searchEverything(data: SearchableData, query: string): SearchResults {
  const needle = query.trim().toLowerCase();
  if (needle.length < 2) {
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

function searchTickets(tickets: Ticket[], needle: string): TicketSearchHit[] {
  const sorted = [...tickets].sort((a, b) => b.lastMessageAt.localeCompare(a.lastMessageAt));
  const hits: TicketSearchHit[] = [];
  for (const ticket of sorted) {
    const matchingMessage = ticket.messages.find((message) => contains(message.body, needle));
    const matchesTicket = contains(ticket.subject, needle) || contains(ticket.customerName, needle);
    if (!matchesTicket && !matchingMessage) {
      continue;
    }
    const excerptSource = matchingMessage ? matchingMessage.body : ticket.preview;
    hits.push({
      id: ticket.id,
      title: ticket.subject,
      excerpt: excerptAround(excerptSource, needle),
      subtitle: ticket.customerName,
      number: ticket.number,
      status: ticket.status,
    });
    if (hits.length === MAX_PER_GROUP) {
      break;
    }
  }
  return hits;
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
  for (const { ticket, message } of matches.slice(0, MAX_PER_GROUP)) {
    hits.push({
      id: message.id,
      title: ticket.subject,
      excerpt: excerptAround(message.body, needle),
      subtitle: message.authorName,
      ticketId: ticket.id,
      ticketNumber: ticket.number,
      ticketStatus: ticket.status,
    });
  }
  return hits;
}

function searchCustomers(customers: Customer[], needle: string): SearchHit[] {
  const sorted = [...customers].sort((a, b) => (b.lastSeenAt ?? b.createdAt).localeCompare(a.lastSeenAt ?? a.createdAt));
  const hits: SearchHit[] = [];
  for (const customer of sorted) {
    const company = customer.company ?? "";
    if (!contains(customer.name, needle) && !contains(customer.email, needle) && !contains(company, needle)) {
      continue;
    }
    const subtitle = company === "" ? customer.email : `${customer.email} · ${company}`;
    hits.push({ id: customer.id, title: customer.name, subtitle });
    if (hits.length === MAX_PER_GROUP) {
      break;
    }
  }
  return hits;
}

function searchArticles(articles: KbArticle[], categories: KbCategory[], needle: string): SearchHit[] {
  const sorted = [...articles].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const hits: SearchHit[] = [];
  for (const article of sorted) {
    const body = plainText(article.body);
    if (!contains(article.title, needle) && !contains(body, needle)) {
      continue;
    }
    const category = categories.find((item) => item.id === article.categoryId);
    hits.push({ id: article.id, title: article.title, excerpt: excerptAround(body, needle), subtitle: category?.name });
    if (hits.length === MAX_PER_GROUP) {
      break;
    }
  }
  return hits;
}

function searchSavedReplies(savedReplies: SavedReply[], needle: string): SavedReplySearchHit[] {
  const sorted = [...savedReplies].sort((a, b) => b.usageCount - a.usageCount);
  const hits: SavedReplySearchHit[] = [];
  for (const reply of sorted) {
    if (!contains(reply.name, needle) && !contains(reply.body, needle)) {
      continue;
    }
    hits.push({ id: reply.id, title: reply.name, excerpt: excerptAround(reply.body, needle), body: reply.body });
    if (hits.length === MAX_PER_GROUP) {
      break;
    }
  }
  return hits;
}

function searchAgents(agents: Agent[], needle: string): SearchHit[] {
  const sorted = [...agents].sort((a, b) => a.name.localeCompare(b.name));
  const hits: SearchHit[] = [];
  for (const agent of sorted) {
    if (!contains(agent.name, needle) && !contains(agent.email, needle)) {
      continue;
    }
    hits.push({ id: agent.id, title: agent.name, subtitle: agent.email });
    if (hits.length === MAX_PER_GROUP) {
      break;
    }
  }
  return hits;
}

/** Markdown without its symbols, so excerpts read as sentences. */
function plainText(markdown: string): string {
  return markdown
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/[#*_`>]/g, "");
}

/** About 120 characters with the first match in the middle, and "…" where the text was cut. */
export function excerptAround(text: string, needle: string): string {
  const flat = text.replace(/\s+/g, " ").trim();
  if (flat.length <= EXCERPT_LENGTH) {
    return flat;
  }
  const matchAt = Math.max(0, flat.toLowerCase().indexOf(needle));
  const room = Math.floor((EXCERPT_LENGTH - needle.length) / 2);
  const end = Math.min(flat.length, Math.max(0, matchAt - room) + EXCERPT_LENGTH);
  const start = Math.max(0, end - EXCERPT_LENGTH);

  let excerpt = flat.slice(start, end).trim();
  if (start > 0) {
    excerpt = `…${excerpt}`;
  }
  if (end < flat.length) {
    excerpt = `${excerpt}…`;
  }
  return excerpt;
}
