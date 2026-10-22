import { Hono } from "hono";
import { z } from "zod";
import { ARTICLE_TITLE_MAX_LENGTH } from "../../shared/knowledge-base";
import type { KbArticleInput } from "../../shared/types";
import { requirePermission } from "../auth/middleware";
import { getKbArticle, listKbArticles, listKbCategories, saveKbArticle } from "../domain/knowledge-base";
import type { AppEnv } from "../env";
import { RequestError } from "../lib/errors";
import { jsonBody, queryParams } from "../lib/validation";

/** The knowledge base: every member reads it; saving an article needs editKnowledgeBase. */
export const knowledgeBaseRoutes = new Hono<AppEnv>();

const articleInputSchema = z.object({
  id: z.string().min(1).optional(),
  categoryId: z.string().min(1),
  title: z.string().trim().min(1).max(ARTICLE_TITLE_MAX_LENGTH),
  body: z.string(),
  status: z.enum(["draft", "published"]),
}) satisfies z.ZodType<KbArticleInput>;

const articleListSchema = z.object({
  categoryId: z.string().optional(),
});

/** The editor asks for a body before publishing; the server holds the same line. */
function checkPublishable(input: KbArticleInput): void {
  if (input.status === "published" && input.body.trim() === "") {
    throw new RequestError(422, "Write the article body before you publish it.");
  }
}

knowledgeBaseRoutes.get("/kb/categories", async (context) => {
  return context.json(await listKbCategories(context.var.db, context.var.member.workspace.id));
});

knowledgeBaseRoutes.get("/kb/articles", queryParams(articleListSchema), async (context) => {
  const categoryId = context.req.valid("query").categoryId ?? null;
  return context.json(await listKbArticles(context.var.db, context.var.member.workspace.id, categoryId));
});

knowledgeBaseRoutes.get("/kb/articles/:articleId", async (context) => {
  return context.json(await getKbArticle(context.var.db, context.var.member.workspace.id, context.req.param("articleId")));
});

knowledgeBaseRoutes.post("/kb/articles", requirePermission("editKnowledgeBase"), jsonBody(articleInputSchema), async (context) => {
  const input = context.req.valid("json");
  checkPublishable(input);
  return context.json(await saveKbArticle(context.var.db, context.var.member, input, new Date()));
});
