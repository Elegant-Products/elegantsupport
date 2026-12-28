import { Hono } from "hono";
import { z } from "zod";
import { requirePermission } from "../auth/middleware";
import { createHelpCentrePreview } from "../domain/help-centre-preview";
import { getHelpCentreSettings, helpCentreAddress, saveHelpCentreSettings } from "../domain/help-centre-settings";
import {
  createKbCategory,
  deleteKbCategory,
  getKbArticle,
  listKbArticles,
  listKbCategories,
  reorderKbArticles,
  reorderKbCategories,
  saveKbArticle,
  updateKbCategory,
} from "../domain/knowledge-base";
import type { AppEnv } from "../env";
import { articleInputSchema, articleOrderSchema, categoryInputSchema, categoryOrderSchema, helpCentreSettingsSchema } from "../lib/schemas";
import { jsonBody, queryParams } from "../lib/validation";

/**
 * The knowledge base and Settings → Help centre. Every member reads them and can
 * preview the help centre; changing categories or saving an article needs editKnowledgeBase, saving the help
 * centre manageSettings.
 */
export const knowledgeBaseRoutes = new Hono<AppEnv>();

const articleListSchema = z.object({
  categoryId: z.string().optional(),
});

knowledgeBaseRoutes.get("/kb/categories", async (context) => {
  return context.json(await listKbCategories(context.var.db, context.var.member.workspace.id));
});

knowledgeBaseRoutes.post("/kb/categories", requirePermission("editKnowledgeBase"), jsonBody(categoryInputSchema), async (context) => {
  const category = await createKbCategory(context.var.db, context.var.member.workspace, context.req.valid("json"), new Date());
  return context.json(category, 201);
});

// Before /kb/categories/:categoryId, so "order" isn't read as an id.
knowledgeBaseRoutes.put("/kb/categories/order", requirePermission("editKnowledgeBase"), jsonBody(categoryOrderSchema), async (context) => {
  const { categoryIds } = context.req.valid("json");
  return context.json(await reorderKbCategories(context.var.db, context.var.member.workspace.id, categoryIds));
});

knowledgeBaseRoutes.put("/kb/categories/:categoryId", requirePermission("editKnowledgeBase"), jsonBody(categoryInputSchema), async (context) => {
  const workspaceId = context.var.member.workspace.id;
  return context.json(await updateKbCategory(context.var.db, workspaceId, context.req.param("categoryId"), context.req.valid("json")));
});

knowledgeBaseRoutes.delete("/kb/categories/:categoryId", requirePermission("editKnowledgeBase"), async (context) => {
  await deleteKbCategory(context.var.db, context.var.member.workspace.id, context.req.param("categoryId"), new Date());
  return context.body(null, 204);
});

knowledgeBaseRoutes.put("/kb/categories/:categoryId/articles/order", requirePermission("editKnowledgeBase"), jsonBody(articleOrderSchema), async (context) => {
  const { articleIds } = context.req.valid("json");
  return context.json(await reorderKbArticles(context.var.db, context.var.member.workspace.id, context.req.param("categoryId"), articleIds));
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
  return context.json(await saveKbArticle(context.var.db, context.var.member, input, new Date()));
});

// ---------- Settings → Help centre ----------

knowledgeBaseRoutes.get("/settings/help-centre", async (context) => {
  const address = await helpCentreAddress(context.env, context.var.db, context.var.member.workspace.id);
  return context.json(await getHelpCentreSettings(context.var.db, context.var.member.workspace, address));
});

knowledgeBaseRoutes.put("/settings/help-centre", requirePermission("manageSettings"), jsonBody(helpCentreSettingsSchema.partial()), async (context) => {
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
