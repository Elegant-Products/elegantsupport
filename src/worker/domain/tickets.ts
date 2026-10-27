import { and, eq, inArray, isNotNull, isNull, ne, notInArray, or, type SQL, sql } from "drizzle-orm";
import { countInboxViews, isInView, orderForView } from "../../shared/inbox-views";
import type { Assignee, Id, InboxCounts, InboxView, Ticket, TicketFilter, TicketPatch, TicketSummary } from "../../shared/types";
import { runTogether, selectByIds, type Db, type Statement } from "../db/client";
import { agents, customers, tags, tickets, ticketTags } from "../db/schema";
import type { SignedInMember } from "../env";
import { notFound, RequestError } from "../lib/errors";
import { getFullTicket, getTicketSummary, selectTicketSummaries } from "./ticket-records";
import { endChat } from "./live-chat";
import { statusColumns } from "./ticket-status";
import { afterTicketChange, agentChanger, type TicketChanger } from "./ticket-effects";

/**
 * The inbox: listing tickets by view, the views' counts, opening a ticket and
 * changing its properties. Which view a ticket is in, and the order, come from
 * shared/inbox-views.ts, the same code the dashboard and the mock use.
 */

// ---------- Lists and counts ----------

/** A first cut in SQL; isInView then decides exactly, the same way the dashboard does. */
function roughlyInView(view: InboxView): SQL | undefined {
  if (view === "snoozed") {
    return isNotNull(tickets.snoozedUntil);
  }
  if (view === "closed") {
    return and(isNull(tickets.snoozedUntil), eq(tickets.status, "closed"));
  }
  if (view === "pending") {
    return and(isNull(tickets.snoozedUntil), eq(tickets.status, "pending"));
  }
  return and(isNull(tickets.snoozedUntil), ne(tickets.status, "closed"));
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

function hasTag(ticket: TicketSummary, tagId: Id | undefined): boolean {
  if (!tagId) {
    return true;
  }
  return ticket.tagIds.includes(tagId);
}

/** The tickets a view and its filters show, in the order the list shows them. Trash is left out. */
export async function listTickets(db: Db, member: SignedInMember, filter: TicketFilter): Promise<TicketSummary[]> {
  let inMailbox: SQL | undefined;
  if (filter.mailboxId) {
    inMailbox = eq(tickets.mailboxId, filter.mailboxId);
  }
  const condition = and(isNull(tickets.trashedAt), roughlyInView(filter.view), inMailbox, matchesSearch(filter.search ?? ""));
  const candidates = await selectTicketSummaries(db, member.workspace.id, condition);
  const shown: TicketSummary[] = [];
  for (const ticket of candidates) {
    if (isInView(ticket, filter.view, member.agent.id) && hasTag(ticket, filter.tagId)) {
      shown.push(ticket);
    }
  }
  return shown.sort(orderForView(filter.view));
}

/** Every view but Closed counts; closed tickets only ever count while snoozed, which closing ends. */
export async function getInboxCounts(db: Db, member: SignedInMember): Promise<InboxCounts> {
  const countable = and(isNull(tickets.trashedAt), or(ne(tickets.status, "closed"), isNotNull(tickets.snoozedUntil)));
  const summaries = await selectTicketSummaries(db, member.workspace.id, countable);
  const hasConversations = await workspaceHasConversations(db, member.workspace.id);
  return { ...countInboxViews(summaries, member.agent.id), hasConversations };
}

/** Whether the workspace has ever had a conversation, closed and Trash included. A brand-new inbox says how to get one. */
async function workspaceHasConversations(db: Db, workspaceId: Id): Promise<boolean> {
  const rows = await db.select({ id: tickets.id }).from(tickets).where(eq(tickets.workspaceId, workspaceId)).limit(1);
  return rows.length > 0;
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
function changedColumns(patch: TicketPatch, before: TicketSummary, now: Date): Partial<typeof tickets.$inferInsert> {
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
