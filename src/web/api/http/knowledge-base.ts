import type { HelpCentrePreview, HelpCentreSettings, KbArticle, KbCategory } from "../../../shared/types";
import type { ApiClient } from "../client";
import { queryString, requestJson } from "./request";

/** The knowledge base and the help centre's settings. The public help centre itself is server-rendered by the Worker. */
export const knowledgeBaseApi: Pick<
  ApiClient,
  | "listKbCategories"
  | "createKbCategory"
  | "updateKbCategory"
  | "reorderKbCategories"
  | "deleteKbCategory"
  | "reorderKbArticles"
  | "listKbArticles"
  | "getKbArticle"
  | "saveKbArticle"
  | "getHelpCentreSettings"
  | "saveHelpCentreSettings"
  | "createHelpCentrePreview"
> = {
  listKbCategories: () => requestJson<KbCategory[]>("GET", "/kb/categories"),
  createKbCategory: (input) => requestJson<KbCategory>("POST", "/kb/categories", input),
  updateKbCategory: (categoryId, input) => requestJson<KbCategory>("PUT", `/kb/categories/${encodeURIComponent(categoryId)}`, input),
  reorderKbCategories: (categoryIds) => requestJson<KbCategory[]>("PUT", "/kb/categories/order", { categoryIds }),
  deleteKbCategory: (categoryId) => requestJson<void>("DELETE", `/kb/categories/${encodeURIComponent(categoryId)}`),
  listKbArticles: (categoryId) => requestJson<KbArticle[]>("GET", `/kb/articles${queryString({ categoryId: categoryId ?? undefined })}`),
  reorderKbArticles: (categoryId, articleIds) =>
    requestJson<KbArticle[]>("PUT", `/kb/categories/${encodeURIComponent(categoryId)}/articles/order`, { articleIds }),
  getKbArticle: (articleId) => requestJson<KbArticle>("GET", `/kb/articles/${encodeURIComponent(articleId)}`),
  saveKbArticle: (input) => requestJson<KbArticle>("POST", "/kb/articles", input),
  getHelpCentreSettings: () => requestJson<HelpCentreSettings>("GET", "/settings/help-centre"),
  saveHelpCentreSettings: (changes) => requestJson<HelpCentreSettings>("PUT", "/settings/help-centre", changes),
  createHelpCentrePreview: () => requestJson<HelpCentrePreview>("POST", "/settings/help-centre/preview"),
};
