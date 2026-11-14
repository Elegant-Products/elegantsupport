import { and, asc, count, eq, gt, isNotNull, isNull, type SQL, sql } from "drizzle-orm";
import { newestFirst } from "../../shared/inbox-views";
import type { Customer, Id, TicketSummary, TrashedCustomer } from "../../shared/types";
import type { Db } from "../db/client";
import { customers, tickets } from "../db/schema";
import type { SignedInMember } from "../env";
import type { ListPage, PageRequest } from "../../shared/pages";
import { notFound } from "../lib/errors";
import { selectTicketSummaries } from "./ticket-records";

/** Customers as People → Customers and the ticket sidebar show them, and their conversations. */

type CustomerRow = typeof customers.$inferSelect;

/** The customer's conversations that aren't in Trash. Written out in full: inside a select, Drizzle leaves the column's table off. */
const ticketCountColumn = sql<number>`(
  SELECT count(*) FROM tickets AS ticket
   WHERE ticket.customer_id = customers.id AND ticket.trashed_at IS NULL)`;

function toCustomer(row: CustomerRow, ticketCount: number): Customer {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    company: row.company,
    createdAt: row.createdAt,
    ticketCount,
    lastSeenAt: row.lastSeenAt,
    trashedAt: row.trashedAt,
  };
}

/** The name, email or company contains the search, ignoring case. */
function matchesSearch(search: string): SQL | undefined {
  const needle = search.trim().toLowerCase();
  if (needle === "") {
    return undefined;
  }
  return sql`instr(lower(${customers.name} || ' ' || ${customers.email} || ' ' || coalesce(${customers.company}, '')), ${needle}) > 0`;
}

async function selectCustomers(db: Db, workspaceId: Id, condition: SQL | undefined, page: PageRequest): Promise<Customer[]> {
  const rows = await db
    .select({ customer: customers, ticketCount: ticketCountColumn })
    .from(customers)
    .where(and(eq(customers.workspaceId, workspaceId), condition))
    .orderBy(asc(customers.name), asc(customers.id))
    .limit(page.limit)
    .offset(page.offset);
  const list: Customer[] = [];
  for (const row of rows) {
    list.push(toCustomer(row.customer, row.ticketCount));
  }
  return list;
}

/**
 * Up to `limit` customers not in Trash, in the order they were added, after the one at
 * `afterPosition`. A customer's position is its rowid. For the data export.
 */
export async function customerPage(db: Db, workspaceId: Id, afterPosition: number, limit: number): Promise<Array<{ position: number; customer: Customer }>> {
  const position = sql<number>`${customers}.rowid`;
  const rows = await db
    .select({ customer: customers, ticketCount: ticketCountColumn, position })
    .from(customers)
    .where(and(eq(customers.workspaceId, workspaceId), isNull(customers.trashedAt), gt(position, afterPosition)))
    .orderBy(asc(position))
    .limit(limit);
  const page: Array<{ position: number; customer: Customer }> = [];
  for (const row of rows) {
    page.push({ position: row.position, customer: toCustomer(row.customer, row.ticketCount) });
  }
  return page;
}

/** Customers not in Trash, by name. */
/** One page of the customers not in Trash whose name, email or company matches, by name, and how many match in all. */
export async function listCustomers(db: Db, member: SignedInMember, search: string, page: PageRequest): Promise<ListPage<Customer>> {
  const workspaceId = member.workspace.id;
  const condition = and(isNull(customers.trashedAt), matchesSearch(search));
  const items = await selectCustomers(db, workspaceId, condition, page);
  const [counted] = await db
    .select({ total: count() })
    .from(customers)
    .where(and(eq(customers.workspaceId, workspaceId), condition));
  return { items, total: counted.total };
}

/** Every conversation the customer has, Trash included: deleting them for good deletes all of these. */
const conversationCountColumn = sql<number>`(
  SELECT count(*) FROM tickets AS ticket
   WHERE ticket.customer_id = customers.id AND ticket.workspace_id = customers.workspace_id)`;

/** Customers in Trash, for the Trash page, with how many conversations deleting each for good would take with them. */
export async function trashedCustomers(db: Db, workspaceId: Id): Promise<TrashedCustomer[]> {
  const rows = await db
    .select({ customer: customers, ticketCount: ticketCountColumn, conversationCount: conversationCountColumn })
    .from(customers)
    .where(and(eq(customers.workspaceId, workspaceId), isNotNull(customers.trashedAt)));
  const list: TrashedCustomer[] = [];
  for (const row of rows) {
    list.push({ ...toCustomer(row.customer, row.ticketCount), conversationCount: row.conversationCount });
  }
  return list;
}

/** A customer in Trash still opens, so the screen can say so. */
export async function getCustomer(db: Db, member: SignedInMember, customerId: Id): Promise<Customer> {
  const [customer] = await selectCustomers(db, member.workspace.id, eq(customers.id, customerId), { offset: 0, limit: 1 });
  if (!customer) {
    throw notFound("customer");
  }
  return customer;
}

/** The customer's conversations not in Trash, newest first. */
export async function listCustomerTickets(db: Db, member: SignedInMember, customerId: Id): Promise<TicketSummary[]> {
  await getCustomer(db, member, customerId);
  const summaries = await selectTicketSummaries(db, member.workspace.id, and(eq(tickets.customerId, customerId), isNull(tickets.trashedAt)));
  return summaries.sort(newestFirst);
}
