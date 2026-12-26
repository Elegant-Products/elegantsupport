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

/** The knowledge base: search, list, read, draft, publish, change a published article, and categories. Taking one down stays with a person in the dashboard. */

const articleId = z.string().min(1).describe("The article's id, like ka_….");

/** What an article's Markdown can hold, for the tools that write one. */
const BODY_FORMAT =
  "Write the body in Markdown: ## and ### headings, lists, links, images, code, quotes and tables. " +
  "A YouTube video is an image whose address is the video's, on a line of its own: ![Its title](https://www.youtube.com/watch?v=…).";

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
  destructive: false,
  openWorld: false,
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
  destructive: false,
  openWorld: false,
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
  destructive: false,
  openWorld: false,
  permission: null,
  run: ({ db, member }, input) => getKbArticle(db, member.workspace.id, input.articleId),
});

const saveDraftArticle = defineTool({
  name: "save_draft_article",
  title: "Create or update a draft article",
  description:
    "Saves a knowledge base article as a draft, which only teammates see until it is published. Without articleId it creates a new draft; " +
    "with one it replaces that draft's category, title and body. For a published article, use update_published_article. " +
    `${BODY_FORMAT} Category ids come from get_workspace_reference.`,
  input: articleInputSchema.pick({ categoryId: true, title: true, body: true }).extend({
    articleId: articleId.optional().describe("The draft to update. Leave it out to create a new draft."),
  }),
  readOnly: false,
  destructive: true,
  openWorld: false,
  permission: "editKnowledgeBase",
  run: async ({ db, member, now }, input) => {
    if (input.articleId) {
      const existing = await getKbArticle(db, member.workspace.id, input.articleId);
      if (existing.status === "published") {
        throw new RequestError(409, "This article is published, so it isn't a draft. Change it with update_published_article.");
      }
    }
    return saveKbArticle(db, member, { id: input.articleId, categoryId: input.categoryId, title: input.title, body: input.body, status: "draft" }, now);
  },
});

const publishArticle = defineTool({
  name: "publish_article",
  title: "Publish a draft article",
  description:
    "Publishes a draft article as it is saved now. In a public category it is on the help centre straight away, where anyone can read it, " +
    "and the AI teammate and the widget can use it. Read it with get_article first, and publish only when the person you work for asked for it. " +
    "Change it afterwards with update_published_article; only a teammate can take it down, in the dashboard.",
  input: z.object({ articleId }),
  readOnly: false,
  destructive: true,
  openWorld: true,
  permission: "editKnowledgeBase",
  run: async ({ db, member, now }, input) => {
    const draft = await getKbArticle(db, member.workspace.id, input.articleId);
    if (draft.trashedAt) {
      throw new RequestError(409, "This article is in Trash. Ask a teammate to restore it first.");
    }
    if (draft.status === "published") {
      throw new RequestError(409, "This article is already published.");
    }
    const { categoryId, title, body } = draft;
    const published = await saveKbArticle(db, member, { id: draft.id, categoryId, title, body, status: "published" }, now);
    return { id: published.id, title: published.title, categoryId: published.categoryId, status: published.status, updatedAt: published.updatedAt };
  },
});

const updatePublishedArticle = defineTool({
  name: "update_published_article",
  title: "Change a published article",
  description:
    "Changes a published article's title, body or category; leave out what shouldn't change. Readers see it straight away on the help centre, " +
    "so read it with get_article first, and change only what the person you work for asked for. A body replaces the whole text. " +
    `${BODY_FORMAT} A new title also changes the article's address on the help centre, and the old address stops working. ` +
    "A category that isn't public takes the article off the help centre. For a draft, use save_draft_article.",
  input: articleInputSchema.pick({ categoryId: true, title: true, body: true }).partial().extend({ articleId }),
  readOnly: false,
  destructive: true,
  openWorld: true,
  permission: "editKnowledgeBase",
  run: async ({ db, member, now }, input) => {
    const existing = await getKbArticle(db, member.workspace.id, input.articleId);
    if (existing.trashedAt) {
      throw new RequestError(409, "This article is in Trash. Ask a teammate to restore it first.");
    }
    if (existing.status !== "published") {
      throw new RequestError(409, "This article is a draft. Change it with save_draft_article.");
    }
    const { categoryId = existing.categoryId, title = existing.title, body = existing.body } = input;
    return saveKbArticle(db, member, { id: existing.id, categoryId, title, body, status: "published" }, now);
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
  destructive: false,
  openWorld: false,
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
  destructive: true,
  openWorld: true,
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
  destructive: true,
  openWorld: true,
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
  destructive: true,
  openWorld: true,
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
  publishArticle,
  updatePublishedArticle,
  createCategory,
  updateCategory,
  reorderCategories,
  deleteCategory,
];
