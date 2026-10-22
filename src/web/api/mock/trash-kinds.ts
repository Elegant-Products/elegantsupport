import type { Agent, Id } from "../../../shared/types";
import { ApiError } from "../client";
import * as data from "./fixtures";
import { store } from "./store";
import { removeFromAllTeams, syncAgentTeams } from "./teams";
import { registerMockTrashKind } from "./trash";

/**
 * The open app's kinds of Trash in the mock: where each kind's records live,
 * and what follows them in and out of Trash. An extension's mock registers its own.
 */

function without<Item extends { id: Id }>(items: Item[], id: Id): Item[] {
  return items.filter((item) => item.id !== id);
}

function checkAgentCanBeTrashed(agent: Agent): void {
  if (agent.roleId === "owner") {
    throw new ApiError(`${agent.name} owns this workspace and can't be moved to Trash.`, 409);
  }
  if (agent.id === data.currentAgentId) {
    throw new ApiError("You can't move yourself to Trash.", 409);
  }
}

/** Conversations assigned to a trashed agent become unassigned, and stay that way if the agent is restored. */
function unassignConversationsOf(agentId: Id): void {
  for (const ticket of store.tickets) {
    if (ticket.assignee.kind === "agent" && ticket.assignee.agentId === agentId) {
      ticket.assignee = { kind: "none" };
    }
  }
}

function removeTagFromTickets(tagId: Id): void {
  for (const ticket of store.tickets) {
    ticket.tagIds = ticket.tagIds.filter((id) => id !== tagId);
  }
}

export function registerCoreTrashKinds(): void {
  registerMockTrashKind("conversation", {
    records: () => store.tickets,
    deleteForever: (ticket) => {
      store.tickets = without(store.tickets, ticket.id);
      store.notifications = store.notifications.filter((notification) => notification.ticketId !== ticket.id);
    },
  });

  registerMockTrashKind("article", {
    records: () => store.kbArticles,
    deleteForever: (article) => {
      store.kbArticles = without(store.kbArticles, article.id);
    },
  });

  registerMockTrashKind("savedReply", {
    records: () => store.savedReplies,
    deleteForever: (savedReply) => {
      store.savedReplies = without(store.savedReplies, savedReply.id);
    },
  });

  // A customer's conversations stay where they are, still showing the customer's name.
  registerMockTrashKind("customer", {
    records: () => store.customers,
    deleteForever: (customer) => {
      store.customers = without(store.customers, customer.id);
    },
  });

  // Tickets keep their links to a tag in Trash; they're only removed when the tag is deleted for good.
  registerMockTrashKind("tag", {
    records: () => store.tags,
    deleteForever: (tag) => {
      store.tags = without(store.tags, tag.id);
      removeTagFromTickets(tag.id);
    },
  });

  // A team in Trash keeps its members; they show on it again when it is restored.
  registerMockTrashKind("team", {
    records: () => store.teams,
    afterTrash: syncAgentTeams,
    afterRestore: syncAgentTeams,
    deleteForever: (team) => {
      store.teams = without(store.teams, team.id);
      syncAgentTeams();
    },
  });

  registerMockTrashKind("agent", {
    records: () => store.agents,
    checkCanTrash: checkAgentCanBeTrashed,
    afterTrash: (agent) => unassignConversationsOf(agent.id),
    deleteForever: (agent) => {
      store.agents = without(store.agents, agent.id);
      removeFromAllTeams(agent.id);
    },
  });
}
