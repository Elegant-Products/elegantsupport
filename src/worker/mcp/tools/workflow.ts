import { z } from "zod";
import { TRASH_RETENTION_DAYS } from "../../../shared/trash";
import { listAutomationRules, reorderAutomationRules, saveAutomationRule } from "../../domain/automation-rules";
import { getKbArticle } from "../../domain/knowledge-base";
import { listSavedReplies, saveSavedReply } from "../../domain/saved-replies";
import { createTag } from "../../domain/tags";
import { moveToTrash } from "../../domain/trash";
import { announceTrashChange, trashKinds } from "../../domain/trash-kinds";
import { publishLiveEvent } from "../../hooks/realtime";
import { RequestError } from "../../lib/errors";
import { automationRuleInputSchema, automationRuleOrderSchema, newTagSchema, savedReplySchema } from "../../lib/schemas";
import { defineTool, type McpTool } from "./tool";

/** What the team works with: tags, saved replies and automation rules, and moving them (or a draft article) to Trash. */

const createTagTool = defineTool({
  name: "create_tag",
  title: "Create a tag",
  description:
    "Creates a tag for conversations. Its name must be new in the workspace, and its color is one of claret, amber, green, blue, slate or violet. " +
    "Returns the tag, whose id update_conversation and automation rules take. Check get_workspace_reference first: the tag may already exist.",
  input: newTagSchema,
  readOnly: false,
  destructive: false,
  openWorld: false,
  permission: "workTickets",
  run: async ({ env, db, member }, input) => {
    const tag = await createTag(db, member, input);
    await publishLiveEvent(env, member.workspace.id, { type: "records_changed", records: "tags" });
    return tag;
  },
});

const listSavedRepliesTool = defineTool({
  name: "list_saved_replies",
  title: "List saved replies",
  description: "The replies the team has saved to reuse, oldest first: each with its id, name, Markdown body and how often it was used.",
  input: z.object({}),
  readOnly: true,
  destructive: false,
  openWorld: false,
  permission: "workTickets",
  run: async ({ db, member }) => {
    const savedReplies = await listSavedReplies(db, member.workspace.id);
    return { savedReplies };
  },
});

const saveSavedReplyTool = defineTool({
  name: "save_saved_reply",
  title: "Create or change a saved reply",
  description:
    "Saves a reply the whole team can reuse. Without savedReplyId it creates one; with one it replaces that reply's name and body. " +
    "Write the body in Markdown. Nothing is sent to a customer.",
  input: savedReplySchema.extend({
    savedReplyId: z.string().min(1).optional().describe("The saved reply to change, from list_saved_replies. Leave it out to create a new one."),
  }),
  readOnly: false,
  destructive: true,
  openWorld: false,
  permission: "workTickets",
  run: async ({ env, db, member, now }, input) => {
    const savedReply = await saveSavedReply(db, member, { id: input.savedReplyId, name: input.name, body: input.body }, now);
    await publishLiveEvent(env, member.workspace.id, { type: "records_changed", records: "savedReplies" });
    return savedReply;
  },
});

const listAutomationRulesTool = defineTool({
  name: "list_automation_rules",
  title: "List automation rules",
  description: "Every automation rule in the order they run: its id, name, whether it is on, trigger, conditions, actions, and how often and when it last ran.",
  input: z.object({}),
  readOnly: true,
  destructive: false,
  openWorld: false,
  permission: null,
  run: async ({ db, member }) => {
    const rules = await listAutomationRules(db, member.workspace.id);
    return { rules };
  },
});

const saveAutomationRuleTool = defineTool({
  name: "save_automation_rule",
  title: "Create or change an automation rule",
  description:
    "Saves a rule: when the trigger happens and every condition matches, its actions run in order. Without id it creates one at the end of the list; " +
    "with one it replaces that rule, so send every field. No conditions means every conversation. " +
    "Ids of mailboxes, tags, teammates and teams come from get_workspace_reference, and saved replies from list_saved_replies. " +
    "A rule that is on acts on real conversations straight away, and sendSavedReply writes to the customer: save it with enabled false when unsure.",
  input: automationRuleInputSchema,
  readOnly: false,
  destructive: true,
  openWorld: true,
  permission: "manageSettings",
  run: ({ db, member }, input) => saveAutomationRule(db, member.workspace.id, input),
});

const reorderAutomationRulesTool = defineTool({
  name: "reorder_automation_rules",
  title: "Reorder automation rules",
  description: "Puts the automation rules in this order, which is the order they run in. Name every rule from list_automation_rules exactly once.",
  input: automationRuleOrderSchema,
  readOnly: false,
  destructive: true,
  openWorld: true,
  permission: "manageSettings",
  run: async ({ db, member }, input) => {
    const rules = await reorderAutomationRules(db, member.workspace.id, input.ruleIds);
    return { rules };
  },
});

const moveToTrashTool = defineTool({
  name: "move_to_trash",
  title: "Move a tag, saved reply, rule or draft to Trash",
  description:
    "Moves a tag, saved reply, automation rule or draft article to Trash. " +
    `A teammate can restore it from Trash in the dashboard for ${TRASH_RETENTION_DAYS} days, then it is deleted for good. ` +
    "A published article is refused: a teammate takes it down in the dashboard. For a conversation, use trash_conversation.",
  input: z.object({
    kind: z.enum(["tag", "savedReply", "automationRule", "article"]),
    id: z.string().min(1).describe("The record's id."),
  }),
  readOnly: false,
  destructive: true,
  openWorld: false,
  // Each kind needs its own permission, which moveToTrash checks.
  permission: null,
  run: async ({ env, db, member, now }, input) => {
    if (input.kind === "article") {
      const article = await getKbArticle(db, member.workspace.id, input.id);
      if (article.status === "published") {
        throw new RequestError(409, "This article is published, so it can't be removed here. Ask a teammate to do it in the dashboard.");
      }
    }
    await moveToTrash(env, db, member, trashKinds[input.kind], input.id, now);
    await announceTrashChange(env, member.workspace.id, input.kind);
    return { movedToTrash: input.id };
  },
});

export const workflowTools: McpTool[] = [
  createTagTool,
  listSavedRepliesTool,
  saveSavedReplyTool,
  listAutomationRulesTool,
  saveAutomationRuleTool,
  reorderAutomationRulesTool,
  moveToTrashTool,
];
