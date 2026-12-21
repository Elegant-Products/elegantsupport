import { z } from "zod";
import { SEARCH_MIN_LENGTH, SEARCH_RESULTS_PER_GROUP } from "../../../shared/search";
import { createKbCategory, getKbArticle, saveKbArticle } from "../../domain/knowledge-base";
import { searchArticles } from "../../domain/search";
import { RequestError } from "../../lib/errors";
import { articleInputSchema, categoryInputSchema } from "../../lib/schemas";
import { defineTool, type McpTool } from "./tool";

/** The knowledge base: search, read, drafts and new categories. Publishing stays with a person in the dashboard. */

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
    "It starts private: a teammate makes it public in Settings → Help centre. Returns the category, whose id save_draft_article takes. " +
    "Check get_workspace_reference first: the category you want may already exist.",
  input: categoryInputSchema,
  readOnly: false,
  permission: "editKnowledgeBase",
  run: ({ db, member, now }, input) => createKbCategory(db, member.workspace, input, now),
});

export const knowledgeBaseTools: McpTool[] = [searchKnowledgeBase, getArticle, saveDraftArticle, createCategory];
