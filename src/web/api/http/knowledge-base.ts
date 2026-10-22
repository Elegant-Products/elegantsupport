import type { HelpCentreSettings, KbArticle, KbCategory } from "../../../shared/types";
import type { ApiClient } from "../client";
import { notBuilt } from "./not-built";
import { queryString, requestJson } from "./request";

/** The knowledge base and the help centre's settings. The public help centre itself is server-rendered by the Worker. */
export const knowledgeBaseApi: Pick<
  ApiClient,
  | "listKbCategories"
  | "listKbArticles"
  | "getKbArticle"
  | "saveKbArticle"
  | "getHelpCentreSettings"
  | "saveHelpCentreSettings"
  | "getHelpCentreSite"
  | "getHelpCentreCollection"
  | "getHelpCentreArticle"
  | "searchHelpCentre"
  | "rateHelpCentreArticle"
> = {
  listKbCategories: () => requestJson<KbCategory[]>("GET", "/kb/categories"),
  listKbArticles: (categoryId) => requestJson<KbArticle[]>("GET", `/kb/articles${queryString({ categoryId: categoryId ?? undefined })}`),
  getKbArticle: (articleId) => requestJson<KbArticle>("GET", `/kb/articles/${encodeURIComponent(articleId)}`),
  saveKbArticle: (input) => requestJson<KbArticle>("POST", "/kb/articles", input),
  getHelpCentreSettings: () => requestJson<HelpCentreSettings>("GET", "/settings/help-centre"),
  saveHelpCentreSettings: (input) => requestJson<HelpCentreSettings>("PUT", "/settings/help-centre", input),
  getHelpCentreSite: () => notBuilt("getHelpCentreSite"),
  getHelpCentreCollection: () => notBuilt("getHelpCentreCollection"),
  getHelpCentreArticle: () => notBuilt("getHelpCentreArticle"),
  searchHelpCentre: () => notBuilt("searchHelpCentre"),
  rateHelpCentreArticle: () => notBuilt("rateHelpCentreArticle"),
};
