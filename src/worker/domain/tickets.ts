import { and, asc, count, desc, eq, inArray, isNotNull, isNull, ne, notInArray, or, type SQL, sql } from "drizzle-orm";
import type { Assignee, Id, InboxCounts, InboxView, Ticket, TicketFilter, TicketPatch, TicketSummary, WorkspaceUnread } from "../../shared/types";
import { runTogether, selectByIds, type Db, type Statement } from "../db/client";
import { findMemberships } from "../auth/memberships";
import { moveSession } from "../auth/sessions";
import { agents, customers, tags, tickets, ticketTags } from "../db/schema";
import type { SignedInMember } from "../env";
import type { ListPage, PageRequest } from "../../shared/pages";
import { notFound, RequestError } from "../lib/errors";
import { getFullTicket, getTicketSummary, ticketSummaryQuery, toTicketSummaries } from "./ticket-records";
import { endChat } from "./live-chat";
import { statusColumns } from "./ticket-status";
import { hasPermission } from "./workspace";
import { afterTicketChange, agentChanger, type TicketChanger } from "./ticket-effects";

/**
 * The inbox: listing tickets by view, the views' counts, opening a ticket and
 * changing its properties. Which view a ticket is in, and the order, are the rules of
 * shared/inbox-views.ts, the code the dashboard and the mock use; here they run in SQL,
 * so lists and counts never load the whole inbox. tests/inbox-views-sql.test.ts checks
 * the SQL against the shared rules ticket by ticket.
 */

// ---------- Lists and counts ----------

/** isInView (shared/inbox-views.ts) as a condition on the tickets table. */
function inView(view: InboxView, currentAgentId: Id): SQL | undefined {
  if (view === "snoozed") {
    return isNotNull(tickets.snoozedUntil);
  }
  const notSnoozed = isNull(tickets.snoozedUntil);
  const notClosed = ne(tickets.status, "closed");
  switch (view) {
    case "unassigned":
      return and(notSnoozed, notClosed, eq(tickets.assigneeKind, "none"));
    case "chats":
      return and(notSnoozed, notClosed, isNotNull(tickets.chatStatus), ne(tickets.chatStatus, "ended"));
    case "mine":
      return and(notSnoozed, notClosed, eq(tickets.assigneeKind, "agent"), eq(tickets.assigneeAgentId, currentAgentId));
    case "ai":
      return and(notSnoozed, notClosed, eq(tickets.assigneeKind, "ai"));
    case "pending":
      return and(notSnoozed, eq(tickets.status, "pending"));
    case "closed":
      return and(notSnoozed, eq(tickets.status, "closed"));
    default:
      return and(notSnoozed, notClosed);
  }
}

/** A chat waiting for a person: the chat queue puts these first (waitingSince in shared/inbox-views.ts). */
const isWaitingChat = sql`(${tickets.chatStatus} = 'waiting' AND ${tickets.chatWaitingSince} IS NOT NULL)`;

/** orderForView (shared/inbox-views.ts) in SQL. The id breaks ties, so a page always ends at the same ticket. */
function orderOfView(view: InboxView): SQL[] {
  if (view === "chats") {
    return [
      sql`CASE WHEN ${isWaitingChat} THEN 0 ELSE 1 END`,
      sql`CASE WHEN ${isWaitingChat} THEN ${tickets.chatWaitingSince} END`,
      desc(tickets.lastMessageAt),
      asc(tickets.id),
    ];
  }
  if (view === "snoozed") {
    return [asc(tickets.snoozedUntil), asc(tickets.id)];
  }
  return [desc(tickets.lastMessageAt), asc(tickets.id)];
}

function hasTagCondition(tagId: Id | undefined): SQL | undefined {
  if (!tagId) {
    return undefined;
  }
  return sql`EXISTS (SELECT 1 FROM ticket_tags AS ticket_tag JOIN tags AS tag ON tag.id = ticket_tag.tag_id
                      WHERE ticket_tag.ticket_id = ${tickets.id} AND ticket_tag.tag_id = ${tagId} AND tag.trashed_at IS NULL)`;
}

/** The subject, the customer's name, "#1044" or any message in the thread contains the words, ignoring case. */
function matchesSearch(search: string): SQL | undefined {
  const needle = search.trim().toLowerCase();
  if (needle === "") {
    return undefined;
  }
  return sql`(
    instr(lower(${tickets.subject}), ${needle}) > 0
    OR instr(lower(${customers.name}), ${needle}) > 0
    OR instr('#' || ${tickets.number}, ${needle}) > 0
    OR EXISTS (SELECT 1 FROM messages AS message
                WHERE message.ticket_id = ${tickets.id} AND instr(lower(message.body), ${needle}) > 0))`;
}

/** The tickets a view and its filters show. Trash is left out. */
function filterCondition(member: SignedInMember, filter: TicketFilter): SQL | undefined {
  let inMailbox: SQL | undefined;
  if (filter.mailboxId) {
    inMailbox = eq(tickets.mailboxId, filter.mailboxId);
  }
  return and(isNull(tickets.trashedAt), inView(filter.view, member.agent.id), inMailbox, hasTagCondition(filter.tagId), matchesSearch(filter.search ?? ""));
}

/** The tickets a view and its filters show, in the order the list shows them. Trash is left out. */
/** One page of a view, in the view's order, and how many tickets the view has in all. The dashboard's inbox and the MCP server's lists both read this. */
export async function listTickets(db: Db, member: SignedInMember, filter: TicketFilter, page: PageRequest): Promise<ListPage<TicketSummary>> {
  const condition = filterCondition(member, filter);
  const rows = await ticketSummaryQuery(db, member.workspace.id, condition)
    .orderBy(...orderOfView(filter.view))
    .limit(page.limit)
    .offset(page.offset);
  const [counted] = await db
    .select({ total: count() })
    .from(tickets)
    .innerJoin(customers, eq(customers.id, tickets.customerId))
    .where(and(eq(tickets.workspaceId, member.workspace.id), condition));
  return { items: toTicketSummaries(rows), total: counted.total };
}

/** How many tickets are in the view, as one SUM in the counting query. */
function countOf(view: InboxView, currentAgentId: Id): SQL<number> {
  return sql<number>`COALESCE(SUM(CASE WHEN ${inView(view, currentAgentId)} THEN 1 ELSE 0 END), 0)`;
}

/** The numbers beside the views, counted in one query: countInboxViews (shared/inbox-views.ts) in SQL. Trash is left out. */
export async function getInboxCounts(db: Db, member: SignedInMember): Promise<InboxCounts> {
  const agentId = member.agent.id;
  const [counts] = await db
    .select({
      unassigned: countOf("unassigned", agentId),
      chats: countOf("chats", agentId),
      mine: countOf("mine", agentId),
      ai: countOf("ai", agentId),
      all: countOf("all", agentId),
      pending: countOf("pending", agentId),
      snoozed: countOf("snoozed", agentId),
    })
    .from(tickets)
    .where(and(eq(tickets.workspaceId, member.workspace.id), isNull(tickets.trashedAt)));
  const hasConversations = await workspaceHasConversations(db, member.workspace.id);
  return { ...counts, hasConversations };
}

/** Whether the workspace has ever had a conversation, closed and Trash included. A brand-new inbox says how to get one. */
async function workspaceHasConversations(db: Db, workspaceId: Id): Promise<boolean> {
  const rows = await db.select({ id: tickets.id }).from(tickets).where(eq(tickets.workspaceId, workspaceId)).limit(1);
  return rows.length > 0;
}

/** One workspace's unread tickets for the agent: countUnreadForAgent (shared/inbox-views.ts) in SQL. */
async function countUnreadInWorkspace(db: Db, member: SignedInMember): Promise<number> {
  const isTheirs = or(inView("mine", member.agent.id), inView("unassigned", member.agent.id));
  const [counted] = await db
    .select({ unread: count() })
    .from(tickets)
    .where(and(eq(tickets.workspaceId, member.workspace.id), eq(tickets.unread, true), isNull(tickets.trashedAt), isTheirs));
  return counted.unread;
}

/**
 * The person's unread tickets in each workspace they belong to: the numbers in the workspace
 * switcher, and added up, the one on the desktop and mobile apps' icon. A workspace where
 * their role can't work on tickets has none.
 */
export async function getUnreadByWorkspace(db: Db, userId: Id): Promise<WorkspaceUnread[]> {
  const unreadByWorkspace: WorkspaceUnread[] = [];
  for (const member of await findMemberships(db, userId)) {
    let unread = 0;
    if (hasPermission(member, "workTickets")) {
      unread = await countUnreadInWorkspace(db, member);
    }
    unreadByWorkspace.push({ workspaceId: member.workspace.id, unread });
  }
  return unreadByWorkspace;
}

/**
 * Moves the session to the workspace a ticket is in, for a notification from another one of
 * the person's workspaces. A ticket in a workspace they don't belong to is a 404.
 */
export async function enterTicketWorkspace(db: Db, member: SignedInMember, sessionToken: string, ticketId: Id): Promise<void> {
  const ticket = await db.query.tickets.findFirst({ columns: { workspaceId: true }, where: eq(tickets.id, ticketId) });
  const memberships = await findMemberships(db, member.agent.userId);
  const target = memberships.find((membership) => membership.workspace.id === ticket?.workspaceId);
  if (!target) {
    throw notFound("ticket");
  }
  await moveSession(db, sessionToken, target.workspace.id);
}

// ---------- One ticket ----------

/** Opening a ticket marks it read. A ticket in Trash still opens, so the screen can say so and offer to restore it. */
export async function openTicket(db: Db, member: SignedInMember, ticketId: Id): Promise<Ticket> {
  const workspaceId = member.workspace.id;
  await db
    .update(tickets)
    .set({ unread: false })
    .where(and(eq(tickets.workspaceId, workspaceId), eq(tickets.id, ticketId)));
  return getFullTicket(db, workspaceId, ticketId);
}

// ---------- Changing a ticket ----------

/** A merged ticket keeps only its history; its conversation goes on in the ticket it was merged into. */
export function checkNotMerged(ticket: TicketSummary): void {
  if (ticket.mergedInto !== null) {
    throw new RequestError(409, `It was merged into #${ticket.mergedInto.number}. Make changes there.`);
  }
}

/** A ticket in Trash has to be restored before it can be worked on. */
export function checkNotTrashed(ticket: TicketSummary): void {
  if (ticket.trashedAt !== null) {
    throw new RequestError(409, "It's in Trash. Restore it first.");
  }
}

/** Snoozing needs a time that hasn't passed yet. */
function checkSnoozeTime(patch: TicketPatch, now: Date): void {
  const until = patch.snoozedUntil;
  if (until && Date.parse(until) <= now.getTime()) {
    throw new RequestError(422, "That time has already passed. Pick a time in the future.");
  }
}

/** A ticket can only go to an agent of its own workspace who isn't in Trash. */
export async function checkAssignee(db: Db, workspaceId: Id, assignee: Assignee | undefined): Promise<void> {
  if (!assignee || assignee.kind !== "agent") {
    return;
  }
  const agent = await db.query.agents.findFirst({
    where: and(eq(agents.workspaceId, workspaceId), eq(agents.id, assignee.agentId), isNull(agents.trashedAt)),
  });
  if (!agent) {
    throw notFound("teammate");
  }
}

/** Only the workspace's own tags, and none from Trash. */
export async function checkTags(db: Db, workspaceId: Id, tagIds: Id[] | undefined): Promise<void> {
  if (!tagIds || tagIds.length === 0) {
    return;
  }
  const found = await selectByIds([...new Set(tagIds)], (chunk) =>
    db
      .select({ id: tags.id })
      .from(tags)
      .where(and(eq(tags.workspaceId, workspaceId), inArray(tags.id, chunk), isNull(tags.trashedAt))),
  );
  if (found.length !== new Set(tagIds).size) {
    throw notFound("tag");
  }
}

/** The ticket's own columns that the patch changes. Closing a ticket also ends its snooze: it has nothing to come back for. */
export function changedColumns(patch: TicketPatch, before: TicketSummary, now: Date): Partial<typeof tickets.$inferInsert> {
  let columns: Partial<typeof tickets.$inferInsert> = {};
  if (patch.status && patch.status !== before.status) {
    columns = statusColumns(patch.status, now);
  }
  if (patch.priority) {
    columns.priority = patch.priority;
  }
  if (patch.assignee) {
    columns.assigneeKind = patch.assignee.kind;
    columns.assigneeAgentId = patch.assignee.kind === "agent" ? patch.assignee.agentId : null;
  }
  if (patch.snoozedUntil !== undefined) {
    columns.snoozedUntil = patch.snoozedUntil;
  }
  if (patch.status === "closed") {
    columns.snoozedUntil = null;
  }
  return columns;
}

/** New tags replace the visible ones. Links to tags in Trash stay, so those tags come back when restored. */
function replaceTags(db: Db, workspaceId: Id, ticketId: Id, tagIds: Id[]): Statement[] {
  const tagsInTrash = db
    .select({ id: tags.id })
    .from(tags)
    .where(and(eq(tags.workspaceId, workspaceId), isNotNull(tags.trashedAt)));
  const statements: Statement[] = [db.delete(ticketTags).where(and(eq(ticketTags.ticketId, ticketId), notInArray(ticketTags.tagId, tagsInTrash)))];
  const uniqueTagIds = new Set(tagIds);
  for (const tagId of uniqueTagIds) {
    statements.push(db.insert(ticketTags).values({ workspaceId, ticketId, tagId }).onConflictDoNothing());
  }
  return statements;
}

/**
 * Changes a ticket's status, priority, assignee, tags or snooze, the way the mock
 * does. However a ticket is closed, a chat that is still live ends first. The ticket's
 * header, bulk actions and automation rules all change tickets through here.
 */
export async function changeTicket(env: Env, db: Db, changer: TicketChanger, ticketId: Id, patch: TicketPatch, now: Date): Promise<TicketSummary> {
  const workspaceId = changer.workspaceId;
  const before = await getTicketSummary(db, workspaceId, ticketId);
  checkNotMerged(before);
  checkNotTrashed(before);
  checkSnoozeTime(patch, now);
  await checkAssignee(db, workspaceId, patch.assignee);
  await checkTags(db, workspaceId, patch.tagIds);

  const statements: Statement[] = [];
  const chatIsLive = before.chat !== null && before.chat.status !== "ended";
  if (patch.status === "closed" && chatIsLive) {
    statements.push(...endChat(db, workspaceId, changer.actor, ticketId, now));
  }
  const columns = changedColumns(patch, before, now);
  if (Object.keys(columns).length > 0) {
    statements.push(
      db
        .update(tickets)
        .set(columns)
        .where(and(eq(tickets.workspaceId, workspaceId), eq(tickets.id, ticketId))),
    );
  }
  if (patch.tagIds) {
    statements.push(...replaceTags(db, workspaceId, ticketId, patch.tagIds));
  }
  await runTogether(db, statements);

  const after = await getTicketSummary(db, workspaceId, ticketId);
  await afterTicketChange(env, db, changer, before, after, now);
  return after;
}

export async function updateTicket(env: Env, db: Db, member: SignedInMember, ticketId: Id, patch: TicketPatch, now: Date): Promise<Ticket> {
  await changeTicket(env, db, agentChanger(member), ticketId, patch, now);
  return getFullTicket(db, member.workspace.id, ticketId);
}
