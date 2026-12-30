import { eq, isNull } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { countInboxViews, countUnreadForAgent, isInView, orderForView } from "../src/shared/inbox-views";
import type { Id, InboxView, LiveChat, TicketStatus, TicketSummary } from "../src/shared/types";
import { tickets } from "../src/worker/db/schema";
import { selectTicketSummaries } from "../src/worker/domain/ticket-records";
import { getInboxCounts, getUnreadByWorkspace, listTickets } from "../src/worker/domain/tickets";
import { memberFor } from "./support/email-world";
import { addAgent, addTag, addTicket, addWorkspace, db } from "./support/world";

/**
 * The inbox's lists and counts run in SQL (domain/tickets.ts); the dashboard and the
 * mock run the same rules in shared/inbox-views.ts. These tests hold the two together
 * over every mix of status, assignee, snooze and chat.
 */

const VIEWS: InboxView[] = ["unassigned", "chats", "mine", "ai", "all", "pending", "snoozed", "closed"];
const STATUSES: TicketStatus[] = ["open", "pending", "closed"];
const CHATS: (LiveChat["status"] | null)[] = [null, "waiting", "active", "ended"];

const MINUTE_MS = 60_000;

type AssigneeKind = "none" | "me" | "other" | "ai";

function agentFor(assignee: AssigneeKind, meId: Id, otherId: Id): Id | undefined {
  if (assignee === "me") {
    return meId;
  }
  if (assignee === "other") {
    return otherId;
  }
  return undefined;
}

async function inboxOfEveryKind() {
  const workspaceId = await addWorkspace();
  const me = await addAgent(workspaceId);
  const other = await addAgent(workspaceId);
  const tagId = await addTag(workspaceId);
  const start = Date.now() - 1000 * MINUTE_MS;
  let index = 0;
  for (const status of STATUSES) {
    for (const assignee of ["none", "me", "other", "ai"] as AssigneeKind[]) {
      for (const snoozed of [false, true]) {
        for (const chat of CHATS) {
          index += 1;
          const ticketId = await addTicket(workspaceId, {
            status,
            assigneeAgentId: agentFor(assignee, me.agentId, other.agentId),
            chat: chat ?? undefined,
            snoozedUntil: snoozed ? new Date(start + 2000 * MINUTE_MS + index * MINUTE_MS).toISOString() : undefined,
            tagIds: index % 3 === 0 ? [tagId] : [],
            lastMessageAt: new Date(start + index * MINUTE_MS).toISOString(),
          });
          // Each waiting chat has waited a different time, so the chat queue's order is clear.
          if (chat === "waiting") {
            const waitingSince = new Date(start - index * MINUTE_MS).toISOString();
            await db.update(tickets).set({ chatWaitingSince: waitingSince }).where(eq(tickets.id, ticketId));
          }
          if (assignee === "ai") {
            await db.update(tickets).set({ assigneeKind: "ai" }).where(eq(tickets.id, ticketId));
          }
        }
      }
    }
  }
  const trashed = await addTicket(workspaceId);
  await db.update(tickets).set({ trashedAt: new Date().toISOString() }).where(eq(tickets.id, trashed));
  const member = await memberFor(me);
  const everything = await selectTicketSummaries(db, workspaceId, isNull(tickets.trashedAt));
  return { workspaceId, member, tagId, everything };
}

/** What the dashboard would show: the shared rules over every ticket. */
function sharedRules(everything: TicketSummary[], view: InboxView, agentId: Id, tagId?: Id): Id[] {
  const shown: TicketSummary[] = [];
  for (const ticket of everything) {
    const tagged = tagId === undefined || ticket.tagIds.includes(tagId);
    if (isInView(ticket, view, agentId) && tagged) {
      shown.push(ticket);
    }
  }
  return shown.sort(orderForView(view)).map((ticket) => ticket.id);
}

/** Every ticket a test inbox has, on one page. */
const WHOLE_VIEW = { offset: 0, limit: 10_000 };

describe("the inbox in SQL", () => {
  it("lists every view, with and without a tag, exactly as shared/inbox-views.ts does", async () => {
    const { member, tagId, everything } = await inboxOfEveryKind();
    for (const view of VIEWS) {
      const listed = (await listTickets(db, member, { view }, WHOLE_VIEW)).items;
      expect([view, listed.map((ticket) => ticket.id)]).toEqual([view, sharedRules(everything, view, member.agent.id)]);
      const tagged = (await listTickets(db, member, { view, tagId }, WHOLE_VIEW)).items;
      expect([view, tagged.map((ticket) => ticket.id)]).toEqual([view, sharedRules(everything, view, member.agent.id, tagId)]);
    }
  });

  it("counts every view as countInboxViews does, without Trash", async () => {
    const { member, everything } = await inboxOfEveryKind();
    const counts = await getInboxCounts(db, member);
    expect(counts).toEqual({ ...countInboxViews(everything, member.agent.id), hasConversations: true });
  });

  it("counts the agent's unread tickets as countUnreadForAgent does, without Trash", async () => {
    const { member, everything } = await inboxOfEveryKind();
    const expected = countUnreadForAgent(everything, member.agent.id);
    expect(expected).toBeGreaterThan(0);
    expect(await getUnreadByWorkspace(db, member.agent.userId)).toEqual([{ workspaceId: member.workspace.id, unread: expected }]);
  });

  it("pages a view in SQL, each page after the last, with the view's total", async () => {
    const { member, everything } = await inboxOfEveryKind();
    const expected = sharedRules(everything, "all", member.agent.id);
    const first = await listTickets(db, member, { view: "all" }, { offset: 0, limit: 5 });
    const second = await listTickets(db, member, { view: "all" }, { offset: 5, limit: 5 });
    expect(first.total).toBe(expected.length);
    expect(first.items.map((ticket) => ticket.id)).toEqual(expected.slice(0, 5));
    expect(second.items.map((ticket) => ticket.id)).toEqual(expected.slice(5, 10));
  });
});
