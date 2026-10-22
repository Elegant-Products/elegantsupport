import type { Agent, Customer, Id, TrashedCustomer } from "../../../shared/types";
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

/** Every conversation the customer has, those in Trash included. */
function ticketIdsOfCustomer(customerId: Id): Id[] {
  const ids: Id[] = [];
  for (const ticket of store.tickets) {
    if (ticket.customerId === customerId) {
      ids.push(ticket.id);
    }
  }
  return ids;
}

function deleteTicket(ticketId: Id): void {
  store.tickets = without(store.tickets, ticketId);
  store.notifications = store.notifications.filter((notification) => notification.ticketId !== ticketId);
}

export function registerCoreTrashKinds(): void {
  registerMockTrashKind("conversation", {
    records: () => store.tickets,
    deleteForever: (ticket) => deleteTicket(ticket.id),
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

  // A customer in Trash keeps their conversations. Deleting the customer for good deletes those conversations too, like the server.
  registerMockTrashKind("customer", {
    records: () => store.customers,
    listAs: (customer: Customer): TrashedCustomer => ({ ...customer, conversationCount: ticketIdsOfCustomer(customer.id).length }),
    deleteForever: (customer: Customer) => {
      for (const ticketId of ticketIdsOfCustomer(customer.id)) {
        deleteTicket(ticketId);
      }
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
