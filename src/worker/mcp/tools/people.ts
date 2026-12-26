import { z } from "zod";
import type { Tag } from "../../../shared/types";
import { listAgents } from "../../domain/agents";
import { getCustomer, listCustomers } from "../../domain/customers";
import { listKbCategories } from "../../domain/knowledge-base";
import { listMailboxes } from "../../domain/mailboxes";
import { listTags } from "../../domain/tags";
import { purchasesForEmail } from "../../domain/stores";
import { listTeams } from "../../domain/teams";
import { hasPermission } from "../../domain/workspace";
import { RequestError } from "../../lib/errors";
import { emailSchema } from "../../lib/schemas";
import { defineTool, MAX_LISTED, type McpTool, type ToolContext } from "./tool";

/** Customers, and the ids the other tools take: teammates, teams, tags, mailboxes and knowledge base categories. */

const findCustomer = defineTool({
  name: "find_customer",
  title: "Find a customer",
  description:
    `Finds customers whose name, email or company contains the words, ignoring case, up to ${MAX_LISTED}. ` +
    "Each has their id, name, email, company, how many conversations they have and when they were last seen. " +
    "To see their conversations, search_conversations with their name or email; for their orders and licences, get_customer_purchases.",
  input: z.object({
    query: z.string().trim().min(1).max(200).describe("A name, an email address or a company, or part of one."),
  }),
  readOnly: true,
  destructive: false,
  openWorld: false,
  permission: "workTickets",
  run: async ({ db, member }, input) => {
    const { total, items } = await listCustomers(db, member, input.query, { offset: 0, limit: MAX_LISTED });
    return { total, shown: items.length, customers: items };
  },
});

/** Their email: given, or the customer's, which also checks the customer is in the caller's workspace. */
async function emailToLookUp(context: ToolContext, input: { customerId?: string; email?: string }): Promise<string> {
  if (input.email) {
    return input.email;
  }
  if (input.customerId) {
    const customer = await getCustomer(context.db, context.member, input.customerId);
    return customer.email;
  }
  throw new RequestError(400, "Give a customerId or an email.");
}

const getCustomerPurchases = defineTool({
  name: "get_customer_purchases",
  title: "Get a customer's purchases",
  description:
    "What each connected store (FluentCart) knows about a customer, looked up by their email: lifetime value and purchase count, " +
    "licences (product, plan, status, expiry, sites used of the limit, the key's last four characters), subscriptions (next renewal) " +
    "and the newest orders. Amounts are in the currency's smallest unit (cents). Give the customer's id from find_customer or a " +
    "conversation, or any email. Answers can be up to 10 minutes old; refresh asks the store again. A store that can't be read says " +
    "why in `problem`, with its last answer when there is one. An empty list means no store is connected.",
  input: z.object({
    customerId: z.string().trim().min(1).max(100).optional().describe("The customer's id. Give this or email."),
    email: emailSchema.optional().describe("An email address to look up. Give this or customerId."),
    refresh: z.boolean().optional().describe("True to ask the stores again instead of using an answer from the last 10 minutes."),
  }),
  readOnly: true,
  destructive: false,
  openWorld: false,
  permission: "workTickets",
  run: async (context, input) => {
    const email = await emailToLookUp(context, input);
    const refresh = input.refresh === true;
    const stores = await purchasesForEmail(context.db, context.env.SETTINGS_ENCRYPTION_KEY, context.member.workspace.id, email, refresh, context.now);
    return { email, stores };
  },
});

const getWorkspaceReference = defineTool({
  name: "get_workspace_reference",
  title: "Workspace ids and names",
  description:
    "Who you are, and the ids the other tools take: teammates (assignees), teams, tags, mailboxes and knowledge base categories. " +
    "Call it once at the start of a session.",
  input: z.object({}),
  readOnly: true,
  destructive: false,
  openWorld: false,
  permission: null,
  run: async ({ db, member, now }) => {
    const teammates = [];
    for (const agent of await listAgents(db, member.workspace.id, now)) {
      if (agent.status === "active") {
        teammates.push({ id: agent.id, name: agent.name, email: agent.email, roleId: agent.roleId, availability: agent.availability });
      }
    }
    const teams = [];
    for (const team of await listTeams(db, member.workspace.id)) {
      teams.push({ id: team.id, name: team.name });
    }
    const categories = [];
    for (const category of await listKbCategories(db, member.workspace.id)) {
      categories.push({ id: category.id, name: category.name });
    }
    const mailboxes = [];
    for (const mailbox of await listMailboxes(db, member.workspace.id)) {
      mailboxes.push({ id: mailbox.id, name: mailbox.name, supportAddress: mailbox.supportAddress });
    }
    // Tags go with conversations, so they need the same permission.
    const tags: Pick<Tag, "id" | "name">[] = [];
    if (hasPermission(member, "workTickets")) {
      for (const tag of await listTags(db, member.workspace.id)) {
        tags.push({ id: tag.id, name: tag.name });
      }
    }
    return {
      you: { agentId: member.agent.id, name: member.agent.name, role: member.role.name, permissions: member.role.permissions },
      workspace: { id: member.workspace.id, name: member.workspace.name },
      teammates,
      teams,
      tags,
      mailboxes,
      knowledgeBaseCategories: categories,
    };
  },
});

export const peopleTools: McpTool[] = [findCustomer, getCustomerPurchases, getWorkspaceReference];
