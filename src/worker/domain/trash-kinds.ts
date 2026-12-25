import { and, eq, isNotNull, type SQL } from "drizzle-orm";
import { OWNER_ROLE_ID } from "../../shared/roles";
import type { Id, LiveRecords, TrashRecords } from "../../shared/types";
import type { Db, Statement } from "../db/client";
import {
  agents,
  attachments,
  automationRules,
  customers,
  emailMessages,
  kbArticles,
  messages,
  savedReplies,
  tags,
  teams,
  tickets,
  users,
  webhookEndpoints,
} from "../db/schema";
import { publishLiveEvent } from "../hooks/realtime";
import type { SignedInMember } from "../env";
import { RequestError } from "../lib/errors";
import { presentAgents } from "./agents";
import { scheduleSnoozeEnd } from "./snooze";
import { toSavedReply } from "./saved-replies";
import { toTag } from "./tags";
import { selectTicketSummaries } from "./ticket-records";
import { getHostTrashKind, getHostTrashKinds } from "../extensions";
import type { TrashedRecord, TrashKindRules } from "./trash";
import { listTrashedKbArticles } from "./knowledge-base";
import { trashedAutomationRules, trashedWebhookEndpoints } from "./trash-records";
import { trashedCustomers } from "./customers";
import { trashedTeams } from "./teams";

/**
 * Every kind of record the open app can put in Trash, and what follows each one in and
 * out. A host adds kinds of its own with registerTrashKind (extensions.ts).
 */

type OpenTrashKind = "conversation" | "article" | "savedReply" | "customer" | "tag" | "team" | "agent" | "webhookEndpoint" | "automationRule";

type OpenTrashKinds = { [Kind in OpenTrashKind]: TrashKindRules<TrashRecords[Kind]> };

async function announceTicket(env: Env, workspaceId: Id, ticketId: Id): Promise<void> {
  await publishLiveEvent(env, workspaceId, { type: "ticket_changed", ticketId });
}

/**
 * What the tickets that match keep in the FILES bucket: their messages' attachments and
 * their inbound emails as they arrived (.eml). One join each, never a list of ticket
 * ids, since a customer can have more tickets than D1 binds parameters for one query.
 */
async function filesOfTicketsWhere(db: Db, workspaceId: Id, ticketCondition: SQL): Promise<string[]> {
  const attachmentRows = await db
    .select({ key: attachments.storageKey })
    .from(attachments)
    .innerJoin(messages, eq(messages.id, attachments.messageId))
    .innerJoin(tickets, eq(tickets.id, messages.ticketId))
    .where(and(eq(attachments.workspaceId, workspaceId), eq(tickets.workspaceId, workspaceId), ticketCondition));
  const emailRows = await db
    .select({ key: emailMessages.originalStorageKey })
    .from(emailMessages)
    .innerJoin(tickets, eq(tickets.id, emailMessages.ticketId))
    .where(and(eq(emailMessages.workspaceId, workspaceId), eq(tickets.workspaceId, workspaceId), isNotNull(emailMessages.originalStorageKey), ticketCondition));
  const keys: string[] = [];
  for (const row of attachmentRows) {
    keys.push(row.key);
  }
  for (const row of emailRows) {
    if (row.key !== null) {
      keys.push(row.key);
    }
  }
  return keys;
}

/** A restored ticket that was snoozed gets its wake-up back; one whose time passed while it was in Trash wakes straight away. */
async function rescheduleSnooze(db: Db, workspaceId: Id, ticketId: Id, now: Date): Promise<void> {
  const [ticket] = await db
    .select({ snoozedUntil: tickets.snoozedUntil })
    .from(tickets)
    .where(and(eq(tickets.workspaceId, workspaceId), eq(tickets.id, ticketId)));
  if (ticket && ticket.snoozedUntil !== null) {
    await scheduleSnoozeEnd(db, workspaceId, ticketId, ticket.snoozedUntil, now);
  }
}

/** Tickets merged into a deleted ticket keep their history but no longer point at it. Messages, tags and notifications go with it. */
function deleteTicket(db: Db, workspaceId: Id, ticketId: Id): Statement[] {
  const unlinkMerged = db
    .update(tickets)
    .set({ mergedIntoTicketId: null })
    .where(and(eq(tickets.workspaceId, workspaceId), eq(tickets.mergedIntoTicketId, ticketId)));
  const remove = db.delete(tickets).where(and(eq(tickets.workspaceId, workspaceId), eq(tickets.id, ticketId)));
  return [unlinkMerged, remove];
}

/** The Owner can't be trashed, and nobody can trash themselves. */
async function checkAgentCanBeTrashed(db: Db, member: SignedInMember, agentId: Id): Promise<void> {
  const [agent] = await db
    .select({ roleId: agents.roleId, name: users.name })
    .from(agents)
    .innerJoin(users, eq(users.id, agents.userId))
    .where(and(eq(agents.workspaceId, member.workspace.id), eq(agents.id, agentId)));
  if (agent && agent.roleId === OWNER_ROLE_ID) {
    throw new RequestError(409, `${agent.name} owns this workspace and can't be moved to Trash.`);
  }
  if (agentId === member.agent.id) {
    throw new RequestError(409, "You can't move yourself to Trash.");
  }
}

/** Conversations assigned to a trashed agent become unassigned, and stay that way if the agent is restored. */
function unassignConversationsOf(db: Db, workspaceId: Id, agentId: Id): Statement[] {
  return [
    db
      .update(tickets)
      .set({ assigneeKind: "none", assigneeAgentId: null })
      .where(and(eq(tickets.workspaceId, workspaceId), eq(tickets.assigneeAgentId, agentId))),
  ];
}

export const trashKinds: OpenTrashKinds = {
  conversation: {
    table: tickets,
    permission: "deleteTickets",
    listTrashed: (db, workspaceId) => selectTicketSummaries(db, workspaceId, isNotNull(tickets.trashedAt)),
    afterRestore: rescheduleSnooze,
    storedFiles: (db, workspaceId, ticketId) => filesOfTicketsWhere(db, workspaceId, eq(tickets.id, ticketId)),
    deleteForever: deleteTicket,
    announce: announceTicket,
  },

  article: {
    table: kbArticles,
    permission: "editKnowledgeBase",
    listTrashed: listTrashedKbArticles,
    deleteForever: (db, workspaceId, id) => [db.delete(kbArticles).where(and(eq(kbArticles.workspaceId, workspaceId), eq(kbArticles.id, id)))],
  },

  savedReply: {
    table: savedReplies,
    permission: "workTickets",
    listTrashed: async (db, workspaceId) => {
      const rows = await db
        .select()
        .from(savedReplies)
        .where(and(eq(savedReplies.workspaceId, workspaceId), isNotNull(savedReplies.trashedAt)));
      return rows.map(toSavedReply);
    },
    deleteForever: (db, workspaceId, id) => [db.delete(savedReplies).where(and(eq(savedReplies.workspaceId, workspaceId), eq(savedReplies.id, id)))],
  },

  // A customer in Trash keeps their conversations. Deleting the customer for good deletes those conversations too.
  customer: {
    table: customers,
    permission: "deleteTickets",
    listTrashed: trashedCustomers,
    storedFiles: (db, workspaceId, customerId) => filesOfTicketsWhere(db, workspaceId, eq(tickets.customerId, customerId)),
    deleteForever: (db, workspaceId, id) => [
      db.delete(tickets).where(and(eq(tickets.workspaceId, workspaceId), eq(tickets.customerId, id))),
      db.delete(customers).where(and(eq(customers.workspaceId, workspaceId), eq(customers.id, id))),
    ],
  },

  // Tickets keep their links to a tag in Trash, so it comes back on them when restored. Deleting it for good removes the links.
  tag: {
    table: tags,
    permission: "manageSettings",
    listTrashed: async (db, workspaceId) => {
      const rows = await db
        .select()
        .from(tags)
        .where(and(eq(tags.workspaceId, workspaceId), isNotNull(tags.trashedAt)));
      return rows.map(toTag);
    },
    deleteForever: (db, workspaceId, id) => [db.delete(tags).where(and(eq(tags.workspaceId, workspaceId), eq(tags.id, id)))],
  },

  // A team in Trash keeps its members; they show on it again when it is restored.
  team: {
    table: teams,
    permission: "manageTeam",
    listTrashed: trashedTeams,
    deleteForever: (db, workspaceId, id) => [db.delete(teams).where(and(eq(teams.workspaceId, workspaceId), eq(teams.id, id)))],
  },

  agent: {
    table: agents,
    permission: "manageTeam",
    listTrashed: async (db, workspaceId) => {
      const rows = await db
        .select({ agent: agents, user: users })
        .from(agents)
        .innerJoin(users, eq(users.id, agents.userId))
        .where(and(eq(agents.workspaceId, workspaceId), isNotNull(agents.trashedAt)));
      return presentAgents(db, workspaceId, rows, new Date());
    },
    checkCanTrash: checkAgentCanBeTrashed,
    afterTrash: unassignConversationsOf,
    deleteForever: (db, workspaceId, id) => [db.delete(agents).where(and(eq(agents.workspaceId, workspaceId), eq(agents.id, id)))],
  },

  webhookEndpoint: {
    table: webhookEndpoints,
    permission: "manageSettings",
    listTrashed: trashedWebhookEndpoints,
    deleteForever: (db, workspaceId, id) => [
      db.delete(webhookEndpoints).where(and(eq(webhookEndpoints.workspaceId, workspaceId), eq(webhookEndpoints.id, id))),
    ],
  },

  automationRule: {
    table: automationRules,
    permission: "manageSettings",
    listTrashed: trashedAutomationRules,
    deleteForever: (db, workspaceId, id) => [db.delete(automationRules).where(and(eq(automationRules.workspaceId, workspaceId), eq(automationRules.id, id)))],
  },
};

function isOpenTrashKind(kind: string): kind is OpenTrashKind {
  return Object.hasOwn(trashKinds, kind);
}

/** The rules for a kind: the open app's own, or one a host registered. Null for a kind nobody has. */
export function findTrashKind(kind: string): TrashKindRules<TrashedRecord> | null {
  if (isOpenTrashKind(kind)) {
    return trashKinds[kind];
  }
  return getHostTrashKind(kind);
}

/** Every kind, the open app's and a host's, for the daily purge. */
export function allTrashKinds(): TrashKindRules<TrashedRecord>[] {
  return [...Object.values(trashKinds), ...getHostTrashKinds()];
}

/** The lists a Trash action changes: Trash itself, and the kind's own list when a dashboard keeps one. */
function listsChangedBy(kind: string): LiveRecords[] {
  if (kind === "tag") {
    return ["trash", "tags"];
  }
  if (kind === "savedReply") {
    return ["trash", "savedReplies"];
  }
  return ["trash"];
}

/** Other open dashboards refresh what the Trash action changed. */
export async function announceTrashChange(env: Env, workspaceId: Id, kind: string): Promise<void> {
  for (const records of listsChangedBy(kind)) {
    await publishLiveEvent(env, workspaceId, { type: "records_changed", records });
  }
}
