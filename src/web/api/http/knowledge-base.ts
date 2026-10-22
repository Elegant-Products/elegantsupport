import type { ApiClient } from "../client";
import { notBuilt } from "./not-built";

/** The knowledge base, the help centre's settings and the public help centre. */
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
  listKbCategories: () => notBuilt("listKbCategories"),
  listKbArticles: () => notBuilt("listKbArticles"),
  getKbArticle: () => notBuilt("getKbArticle"),
  saveKbArticle: () => notBuilt("saveKbArticle"),
  getHelpCentreSettings: () => notBuilt("getHelpCentreSettings"),
  saveHelpCentreSettings: () => notBuilt("saveHelpCentreSettings"),
  getHelpCentreSite: () => notBuilt("getHelpCentreSite"),
  getHelpCentreCollection: () => notBuilt("getHelpCentreCollection"),
  getHelpCentreArticle: () => notBuilt("getHelpCentreArticle"),
  searchHelpCentre: () => notBuilt("searchHelpCentre"),
  rateHelpCentreArticle: () => notBuilt("rateHelpCentreArticle"),
};
