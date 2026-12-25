import { z } from "zod";
import { SEARCH_MIN_LENGTH, SEARCH_RESULTS_PER_GROUP } from "../../../shared/search";
import {
  createKbCategory,
  deleteKbCategory,
  getKbArticle,
  listKbArticles,
  reorderKbCategories,
  saveKbArticle,
  updateKbCategory,
} from "../../domain/knowledge-base";
import { searchArticles } from "../../domain/search";
import { RequestError } from "../../lib/errors";
import { articleInputSchema, categoryInputSchema } from "../../lib/schemas";
import { defineTool, MAX_LISTED, type McpTool } from "./tool";

/** The knowledge base: search, list, read, drafts, and categories. Publishing stays with a person in the dashboard. */

const articleId = z.string().min(1).describe("The article's id, like ka_….");

const searchKnowledgeBase = defineTool({
  name: "search_knowledge_base",
  title: "Search the knowledge base",
  description:
    `Finds knowledge base articles whose title or body contains the words, ignoring case: up to ${SEARCH_RESULTS_PER_GROUP}, most recently updated first, ` +
    "drafts included. Each has its id, title, category and an excerpt around the match; read one with get_article, which also says whether it is published.",
  input: z.object({
    query: z.string().trim().min(SEARCH_MIN_LENGTH).max(200).describe(`At least ${SEARCH_MIN_LENGTH} characters.`),
  }),
  readOnly: true,
  permission: null,
  run: async ({ db, member }, input) => {
    const articles = await searchArticles(db, member.workspace.id, input.query.toLowerCase());
    return { articles };
  },
});

const listArticles = defineTool({
  name: "list_articles",
  title: "List articles",
  description:
    `Lists the knowledge base's articles, most recently updated first, up to ${MAX_LISTED}: each with its id, title, category id, status (draft or published), ` +
    "views, helpful votes and when it was last updated. Read one's body with get_article.",
  input: z.object({
    categoryId: z.string().min(1).optional().describe("Only articles in this category."),
    status: articleInputSchema.shape.status.optional().describe("Only drafts, or only published articles."),
  }),
  readOnly: true,
  permission: null,
  run: async ({ db, member }, input) => {
    const matching = [];
    for (const article of await listKbArticles(db, member.workspace.id, input.categoryId ?? null)) {
      if (input.status && article.status !== input.status) {
        continue;
      }
      const { id, title, categoryId, status, views, helpfulVotes, updatedAt } = article;
      matching.push({ id, title, categoryId, status, views, helpfulVotes, updatedAt });
    }
    const articles = matching.slice(0, MAX_LISTED);
    return { total: matching.length, shown: articles.length, articles };
  },
});

const getArticle = defineTool({
  name: "get_article",
  title: "Read an article",
  description:
    "Reads one knowledge base article: its title, Markdown body, category id, status (draft or published), author and when it was last updated. " +
    "A published article in a public category is on the help centre; a draft is seen only by teammates.",
  input: z.object({ articleId }),
  readOnly: true,
  permission: null,
  run: ({ db, member }, input) => getKbArticle(db, member.workspace.id, input.articleId),
});

const saveDraftArticle = defineTool({
  name: "save_draft_article",
  title: "Create or update a draft article",
  description:
    "Saves a knowledge base article as a draft, for a teammate to review and publish in the dashboard. Without articleId it creates a new draft; " +
    "with one it replaces that draft's category, title and body. A published article can't be changed here. " +
    "Write the body in Markdown. Category ids come from get_workspace_reference.",
  input: articleInputSchema.pick({ categoryId: true, title: true, body: true }).extend({
    articleId: articleId.optional().describe("The draft to update. Leave it out to create a new draft."),
  }),
  readOnly: false,
  permission: "editKnowledgeBase",
  run: async ({ db, member, now }, input) => {
    if (input.articleId) {
      const existing = await getKbArticle(db, member.workspace.id, input.articleId);
      if (existing.status === "published") {
        throw new RequestError(409, "This article is published, so it can't be changed here. Ask a teammate to edit it in the dashboard.");
      }
    }
    return saveKbArticle(db, member, { id: input.articleId, categoryId: input.categoryId, title: input.title, body: input.body, status: "draft" }, now);
  },
});

const createCategory = defineTool({
  name: "create_kb_category",
  title: "Create a knowledge base category",
  description:
    "Adds a category at the end of the knowledge base, for grouping articles. Its name must be new in the workspace; " +
    "the description shows under it on the help centre, and the icon is one of book, rocket, key, form, cart, plug or flask. " +
    "It starts private: update_help_centre_settings makes it public. Returns the category, whose id save_draft_article takes. " +
    "Check get_workspace_reference first: the category you want may already exist.",
  input: categoryInputSchema,
  readOnly: false,
  permission: "editKnowledgeBase",
  run: ({ db, member, now }, input) => createKbCategory(db, member.workspace, input, now),
});

const categoryId = z.string().min(1).describe("The category's id, like kc_…, from get_workspace_reference.");

const updateCategory = defineTool({
  name: "update_kb_category",
  title: "Rename or change a category",
  description:
    "Replaces a knowledge base category's name, description and icon (book, rocket, key, form, cart, plug or flask): pass all three, " +
    "keeping the ones that shouldn't change. Its help centre address follows the new name, and the old address redirects to it.",
  input: categoryInputSchema.extend({ categoryId }),
  readOnly: false,
  permission: "editKnowledgeBase",
  run: ({ db, member }, input) => {
    const { categoryId: id, ...changes } = input;
    return updateKbCategory(db, member.workspace.id, id, changes);
  },
});

const reorderCategories = defineTool({
  name: "reorder_kb_categories",
  title: "Reorder the categories",
  description:
    "Puts the knowledge base's categories in this order, which the help centre shows too. Name every category exactly once, " +
    "first to last; get_workspace_reference lists them in their current order. Returns them in the new order.",
  input: z.object({
    categoryIds: z.array(z.string().min(1)).min(1).max(500).describe("Every category's id, in the new order."),
  }),
  readOnly: false,
  permission: "editKnowledgeBase",
  run: async ({ db, member }, input) => {
    const categories = await reorderKbCategories(db, member.workspace.id, input.categoryIds);
    return { categories };
  },
});

const deleteCategory = defineTool({
  name: "delete_kb_category",
  title: "Delete an empty category",
  description:
    "Deletes a knowledge base category for good and takes it off the help centre. Only an empty one: " +
    "a category with articles, drafts or articles in Trash included, is refused, so move them first. It can't be undone.",
  input: z.object({ categoryId }),
  readOnly: false,
  permission: "editKnowledgeBase",
  run: async ({ db, member, now }, input) => {
    await deleteKbCategory(db, member.workspace.id, input.categoryId, now);
    return { deleted: input.categoryId };
  },
});

export const knowledgeBaseTools: McpTool[] = [
  searchKnowledgeBase,
  listArticles,
  getArticle,
  saveDraftArticle,
  createCategory,
  updateCategory,
  reorderCategories,
  deleteCategory,
];
