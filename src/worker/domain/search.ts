import { and, asc, desc, eq, isNull, or, type SQL, sql, type SQLWrapper } from "drizzle-orm";
import { excerptAround, plainText, SEARCH_MIN_LENGTH, SEARCH_RESULTS_PER_GROUP } from "../../shared/search";
import type { Id, MessageSearchHit, SavedReplySearchHit, SearchHit, SearchResults, TicketSearchHit } from "../../shared/types";
import type { Db } from "../db/client";
import { agents, customers, kbArticles, kbCategories, messages, savedReplies, tickets, users } from "../db/schema";
import type { SignedInMember } from "../env";

/**
 * Search across the workspace: tickets, messages, customers, articles, saved replies and
 * teammates, the same rules as the mock (src/web/api/mock/search.ts): case-insensitive
 * substring matches, at least 2 characters, newest first, five of each. Trash is left out.
 *
 * It matches with instr(lower(…)) rather than D1's FTS5: FTS5 matches whole words or
 * word prefixes, and its trigram tokenizer, the one that finds text inside words,
 * needs 3 characters, so neither keeps the mock's "any 2 characters anywhere" rule. It
 * is also the rule the inbox's own search box uses (domain/tickets.ts). Each query reads
 * one workspace's rows, which is fine at helpdesk sizes; FTS5 is the step up if a
 * workspace's messages grow into the millions.
 */

/** The column contains the needle (already lower-case). */
function contains(column: SQLWrapper, needle: string): SQL {
  return sql`instr(lower(${column}), ${needle}) > 0`;
}

function emptySearchResults(): SearchResults {
  return { tickets: [], messages: [], customers: [], articles: [], savedReplies: [], agents: [] };
}

async function searchTickets(db: Db, workspaceId: Id, needle: string): Promise<TicketSearchHit[]> {
  // The ticket's first message that matches, for the excerpt.
  const matchingBody = sql<string | null>`(
    SELECT message.body FROM ${messages} AS message
     WHERE message.ticket_id = ${tickets.id} AND instr(lower(message.body), ${needle}) > 0
     ORDER BY message.created_at LIMIT 1)`;
  const rows = await db
    .select({
      id: tickets.id,
      number: tickets.number,
      subject: tickets.subject,
      status: tickets.status,
      snoozedUntil: tickets.snoozedUntil,
      preview: tickets.preview,
      customerName: customers.name,
      matchingBody,
    })
    .from(tickets)
    .innerJoin(customers, eq(customers.id, tickets.customerId))
    .where(
      and(
        eq(tickets.workspaceId, workspaceId),
        isNull(tickets.trashedAt),
        or(contains(tickets.subject, needle), contains(customers.name, needle), sql`${matchingBody} IS NOT NULL`),
      ),
    )
    .orderBy(desc(tickets.lastMessageAt))
    .limit(SEARCH_RESULTS_PER_GROUP);
  const hits: TicketSearchHit[] = [];
  for (const row of rows) {
    hits.push({
      id: row.id,
      title: row.subject,
      excerpt: excerptAround(row.matchingBody ?? row.preview, needle),
      subtitle: row.customerName,
      number: row.number,
      status: row.status,
      snoozedUntil: row.snoozedUntil,
    });
  }
  return hits;
}

async function searchMessages(db: Db, workspaceId: Id, needle: string): Promise<MessageSearchHit[]> {
  const rows = await db
    .select({ message: messages, ticket: tickets })
    .from(messages)
    .innerJoin(tickets, eq(tickets.id, messages.ticketId))
    .where(and(eq(messages.workspaceId, workspaceId), isNull(tickets.trashedAt), contains(messages.body, needle)))
    .orderBy(desc(messages.createdAt))
    .limit(SEARCH_RESULTS_PER_GROUP);
  const hits: MessageSearchHit[] = [];
  for (const { message, ticket } of rows) {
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

function customerSubtitle(email: string, company: string | null): string {
  if (company === null || company === "") {
    return email;
  }
  return `${email} · ${company}`;
}

async function searchCustomers(db: Db, workspaceId: Id, needle: string): Promise<SearchHit[]> {
  const rows = await db
    .select()
    .from(customers)
    .where(
      and(
        eq(customers.workspaceId, workspaceId),
        isNull(customers.trashedAt),
        or(contains(customers.name, needle), contains(customers.email, needle), contains(sql`coalesce(${customers.company}, '')`, needle)),
      ),
    )
    .orderBy(desc(sql`coalesce(${customers.lastSeenAt}, ${customers.createdAt})`))
    .limit(SEARCH_RESULTS_PER_GROUP);
  const hits: SearchHit[] = [];
  for (const customer of rows) {
    hits.push({ id: customer.id, title: customer.name, subtitle: customerSubtitle(customer.email, customer.company) });
  }
  return hits;
}

/** Articles of every status whose title or body contains the needle (trimmed and lower-cased). The MCP server's knowledge base search uses it too. */
export async function searchArticles(db: Db, workspaceId: Id, needle: string): Promise<SearchHit[]> {
  const rows = await db
    .select({ id: kbArticles.id, title: kbArticles.title, body: kbArticles.body, categoryName: kbCategories.name })
    .from(kbArticles)
    .leftJoin(kbCategories, eq(kbCategories.id, kbArticles.categoryId))
    .where(
      and(eq(kbArticles.workspaceId, workspaceId), isNull(kbArticles.trashedAt), or(contains(kbArticles.title, needle), contains(kbArticles.body, needle))),
    )
    .orderBy(desc(kbArticles.updatedAt))
    .limit(SEARCH_RESULTS_PER_GROUP);
  const hits: SearchHit[] = [];
  for (const article of rows) {
    hits.push({ id: article.id, title: article.title, excerpt: excerptAround(plainText(article.body), needle), subtitle: article.categoryName ?? undefined });
  }
  return hits;
}

async function searchSavedReplies(db: Db, workspaceId: Id, needle: string): Promise<SavedReplySearchHit[]> {
  const rows = await db
    .select()
    .from(savedReplies)
    .where(
      and(
        eq(savedReplies.workspaceId, workspaceId),
        isNull(savedReplies.trashedAt),
        or(contains(savedReplies.name, needle), contains(savedReplies.body, needle)),
      ),
    )
    .orderBy(desc(savedReplies.usageCount))
    .limit(SEARCH_RESULTS_PER_GROUP);
  const hits: SavedReplySearchHit[] = [];
  for (const reply of rows) {
    hits.push({ id: reply.id, title: reply.name, excerpt: excerptAround(reply.body, needle), body: reply.body });
  }
  return hits;
}

async function searchAgents(db: Db, workspaceId: Id, needle: string): Promise<SearchHit[]> {
  const rows = await db
    .select({ id: agents.id, name: users.name, email: users.email })
    .from(agents)
    .innerJoin(users, eq(users.id, agents.userId))
    .where(and(eq(agents.workspaceId, workspaceId), isNull(agents.trashedAt), or(contains(users.name, needle), contains(users.email, needle))))
    .orderBy(asc(users.name))
    .limit(SEARCH_RESULTS_PER_GROUP);
  const hits: SearchHit[] = [];
  for (const agent of rows) {
    hits.push({ id: agent.id, title: agent.name, subtitle: agent.email });
  }
  return hits;
}

export async function search(db: Db, member: SignedInMember, query: string): Promise<SearchResults> {
  const needle = query.trim().toLowerCase();
  if (needle.length < SEARCH_MIN_LENGTH) {
    return emptySearchResults();
  }
  const workspaceId = member.workspace.id;
  return {
    tickets: await searchTickets(db, workspaceId, needle),
    messages: await searchMessages(db, workspaceId, needle),
    customers: await searchCustomers(db, workspaceId, needle),
    articles: await searchArticles(db, workspaceId, needle),
    savedReplies: await searchSavedReplies(db, workspaceId, needle),
    agents: await searchAgents(db, workspaceId, needle),
  };
}
