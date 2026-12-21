import { Hono } from "hono";
import { z } from "zod";
import { HELP_CENTRE_INTRO_MAX_LENGTH, HELP_CENTRE_TITLE_MAX_LENGTH } from "../../shared/help-centre";
import type { HelpCentreSettingsInput, KbArticleInput } from "../../shared/types";
import { requirePermission } from "../auth/middleware";
import { createHelpCentrePreview } from "../domain/help-centre-preview";
import { getHelpCentreSettings, helpCentreAddress, saveHelpCentreSettings } from "../domain/help-centre-settings";
import { createKbCategory, getKbArticle, listKbArticles, listKbCategories, saveKbArticle } from "../domain/knowledge-base";
import type { AppEnv } from "../env";
import { RequestError } from "../lib/errors";
import { articleInputSchema, categoryInputSchema } from "../lib/schemas";
import { jsonBody, queryParams } from "../lib/validation";

/**
 * The knowledge base and Settings → Help centre. Every member reads them and can
 * preview the help centre; adding a category or saving an article needs editKnowledgeBase, saving the help
 * centre manageSettings.
 */
export const knowledgeBaseRoutes = new Hono<AppEnv>();

/** More collections than a help centre has; the domain looks them up in chunks either way. */
const MAX_PUBLIC_CATEGORIES = 500;

const helpCentreSettingsSchema = z.object({
  enabled: z.boolean(),
  title: z.string().trim().min(1).max(HELP_CENTRE_TITLE_MAX_LENGTH),
  intro: z.string().trim().max(HELP_CENTRE_INTRO_MAX_LENGTH),
  publicCategoryIds: z.array(z.string().min(1)).max(MAX_PUBLIC_CATEGORIES),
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

knowledgeBaseRoutes.post("/kb/categories", requirePermission("editKnowledgeBase"), jsonBody(categoryInputSchema), async (context) => {
  const category = await createKbCategory(context.var.db, context.var.member.workspace.id, context.req.valid("json"));
  return context.json(category, 201);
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
  const address = await helpCentreAddress(context.env, context.var.db, context.var.member.workspace.id);
  return context.json(await getHelpCentreSettings(context.var.db, context.var.member.workspace, address));
});

knowledgeBaseRoutes.put("/settings/help-centre", requirePermission("manageSettings"), jsonBody(helpCentreSettingsSchema), async (context) => {
  const address = await helpCentreAddress(context.env, context.var.db, context.var.member.workspace.id);
  const input = context.req.valid("json");
  return context.json(await saveHelpCentreSettings(context.var.db, context.var.member.workspace, input, address, new Date()));
});

/** Preview: a short-lived link to the help centre that opens it even while it's off. */
knowledgeBaseRoutes.post("/settings/help-centre/preview", async (context) => {
  const { db, member } = context.var;
  const address = await helpCentreAddress(context.env, db, member.workspace.id);
  return context.json(await createHelpCentrePreview(db, member.workspace.id, address, new Date()));
});
