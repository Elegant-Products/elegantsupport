import { z } from "zod";
import type { Tag } from "../../../shared/types";
import { listAgents } from "../../domain/agents";
import { listCustomers } from "../../domain/customers";
import { listKbCategories } from "../../domain/knowledge-base";
import { listMailboxes } from "../../domain/mailboxes";
import { listTags } from "../../domain/tags";
import { hasPermission } from "../../domain/workspace";
import { defineTool, firstPage, MAX_LISTED, type McpTool } from "./tool";

/** Customers, and the ids the other tools take: teammates, tags, mailboxes and knowledge base categories. */

const findCustomer = defineTool({
  name: "find_customer",
  title: "Find a customer",
  description:
    `Finds customers whose name, email or company contains the words, ignoring case, up to ${MAX_LISTED}. ` +
    "Each has their id, name, email, company, how many conversations they have, when they were last seen, and their licence when one is known. " +
    "To see their conversations, search_conversations with their name or email.",
  input: z.object({
    query: z.string().trim().min(1).max(200).describe("A name, an email address or a company, or part of one."),
  }),
  readOnly: true,
  permission: "workTickets",
  run: async ({ db, member }, input) => {
    const { total, shown } = firstPage(await listCustomers(db, member, input.query));
    return { total, shown: shown.length, customers: shown };
  },
});

const getWorkspaceReference = defineTool({
  name: "get_workspace_reference",
  title: "Workspace ids and names",
  description:
    "Who you are, and the ids the other tools take: teammates (assignees), tags, mailboxes and knowledge base categories. " +
    "Call it once at the start of a session.",
  input: z.object({}),
  readOnly: true,
  permission: null,
  run: async ({ db, member, now }) => {
    const teammates = [];
    for (const agent of await listAgents(db, member.workspace.id, now)) {
      if (agent.status === "active") {
        teammates.push({ id: agent.id, name: agent.name, email: agent.email, roleId: agent.roleId, availability: agent.availability });
      }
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
      tags,
      mailboxes,
      knowledgeBaseCategories: categories,
    };
  },
});

export const peopleTools: McpTool[] = [findCustomer, getWorkspaceReference];
