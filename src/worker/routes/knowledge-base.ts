import { Hono } from "hono";
import { z } from "zod";
import { HELP_CENTRE_INTRO_MAX_LENGTH, HELP_CENTRE_TITLE_MAX_LENGTH } from "../../shared/help-centre";
import { ARTICLE_TITLE_MAX_LENGTH } from "../../shared/knowledge-base";
import type { HelpCentreSettingsInput, KbArticleInput } from "../../shared/types";
import { requirePermission } from "../auth/middleware";
import { getHelpCentreSettings, helpCentreAddress, saveHelpCentreSettings } from "../domain/help-centre-settings";
import { getKbArticle, listKbArticles, listKbCategories, saveKbArticle } from "../domain/knowledge-base";
import type { AppEnv } from "../env";
import { RequestError } from "../lib/errors";
import { jsonBody, queryParams } from "../lib/validation";

/**
 * The knowledge base and Settings → Help centre. Every member reads them;
 * saving an article needs editKnowledgeBase, saving the help centre manageSettings.
 */
export const knowledgeBaseRoutes = new Hono<AppEnv>();

const articleInputSchema = z.object({
  id: z.string().min(1).optional(),
  categoryId: z.string().min(1),
  title: z.string().trim().min(1).max(ARTICLE_TITLE_MAX_LENGTH),
  body: z.string(),
  status: z.enum(["draft", "published"]),
}) satisfies z.ZodType<KbArticleInput>;

const helpCentreSettingsSchema = z.object({
  enabled: z.boolean(),
  title: z.string().trim().min(1).max(HELP_CENTRE_TITLE_MAX_LENGTH),
  intro: z.string().trim().max(HELP_CENTRE_INTRO_MAX_LENGTH),
  publicCategoryIds: z.array(z.string().min(1)),
  contactUs: z.boolean(),
}) satisfies z.ZodType<HelpCentreSettingsInput>;

const articleListSchema = z.object({
  categoryId: z.string().optional(),
});

/** The editor asks for a body before publishing; the server holds the same line. */
function checkPublishable(input: KbArticleInput): void {
  if (input.status === "published" && input.body.trim() === "") {
    throw new RequestError(422, "Write the article body.");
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

// ---------- Settings → Help centre ----------

knowledgeBaseRoutes.get("/settings/help-centre", async (context) => {
  const address = helpCentreAddress(context.req.url);
  return context.json(await getHelpCentreSettings(context.var.db, context.var.member.workspace, address));
});

knowledgeBaseRoutes.put("/settings/help-centre", requirePermission("manageSettings"), jsonBody(helpCentreSettingsSchema), async (context) => {
  const address = helpCentreAddress(context.req.url);
  const input = context.req.valid("json");
  return context.json(await saveHelpCentreSettings(context.var.db, context.var.member.workspace, input, address, new Date()));
});
