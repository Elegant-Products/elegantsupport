import { useQuery, type QueryKey } from "@tanstack/react-query";
import type { Id } from "../../shared/types";
import { api } from "../api";
import { keys, useApiMutation } from "../api/queries";

/** The help centre's data: its settings for agents, and the public pages customers read. */

/** Searches start at this many characters, like the server's. */
export const MIN_SEARCH_LENGTH = 2;

export const helpCentreKeys = {
  all: ["help-centre"] as QueryKey,
  settings: ["help-centre", "settings"] as QueryKey,
  site: ["help-centre", "site"] as QueryKey,
  collection: (slug: string) => ["help-centre", "collection", slug] as QueryKey,
  article: (slug: string) => ["help-centre", "article", slug] as QueryKey,
  search: (query: string) => ["help-centre", "search", query] as QueryKey,
};

export const useHelpCentreSettings = () => useQuery({ queryKey: helpCentreKeys.settings, queryFn: api.getHelpCentreSettings });

/** Refreshes the public pages too, since the title, intro and collections show on them. */
export const useSaveHelpCentreSettings = () => useApiMutation(api.saveHelpCentreSettings, [helpCentreKeys.all]);

// ---------- The public help centre ----------

export const useHelpCentreSite = () => useQuery({ queryKey: helpCentreKeys.site, queryFn: api.getHelpCentreSite });

export function useHelpCentreCollection(slug: string) {
  return useQuery({ queryKey: helpCentreKeys.collection(slug), queryFn: () => api.getHelpCentreCollection(slug) });
}

export function useHelpCentreArticle(slug: string) {
  return useQuery({ queryKey: helpCentreKeys.article(slug), queryFn: () => api.getHelpCentreArticle(slug) });
}

export function useHelpCentreSearch(query: string) {
  const trimmed = query.trim();
  return useQuery({
    queryKey: helpCentreKeys.search(trimmed),
    queryFn: () => api.searchHelpCentre(trimmed),
    enabled: trimmed.length >= MIN_SEARCH_LENGTH,
  });
}

/** Nothing on the page needs refreshing after a vote. */
/** A vote shows in the knowledge base's Helpful column, so the knowledge base refreshes. */
export function useRateHelpCentreArticle() {
  return useApiMutation((input: { articleId: Id; helpful: boolean }) => api.rateHelpCentreArticle(input.articleId, input.helpful), [keys.kb]);
}
