import { helpCentrePaths } from "../../shared/help-centre";
import type { HelpCentreArticleSummary } from "../../shared/types";
import { pageLink, type PageContext } from "./page-context";
import { Highlight } from "./ui";

const MAX_SUGGESTIONS = 8;

const suggestionClasses = "block rounded-control px-3 py-2.5 hover:bg-brand-50 aria-selected:bg-brand-50";

interface SearchSuggestionsProps {
  page: PageContext;
  query: string;
  results: HelpCentreArticleSummary[];
}

/** The line above the suggestions, which the search box also reads out. */
function statusText({ page, query, results }: SearchSuggestionsProps): string {
  if (results.length === 0) {
    return page.t("search.noResultsTitle", { query });
  }
  return page.t("search.resultsTitle", { count: results.length, query });
}

/**
 * What drops down under the search box while someone types: a piece of a page,
 * not a whole one. /help-centre/search.js fetches it and puts it in the box's
 * panel. The matches are the results page's own, in the same order.
 */
export function SearchSuggestions({ page, query, results }: SearchSuggestionsProps) {
  const { t } = page;
  return (
    <div data-search-status-text={statusText({ page, query, results })}>
      {results.length === 0 ? <p class="px-3 pb-2 text-[13px] text-muted">{t("search.noResultsBody")}</p> : null}
      {results.slice(0, MAX_SUGGESTIONS).map((article) => (
        <a role="option" aria-selected="false" href={pageLink(helpCentrePaths.article(article.slug))} class={suggestionClasses}>
          <span class="block font-semibold text-ink">
            <Highlight text={article.title} query={query} />
          </span>
          <span class="block text-xs text-brand-ink">{article.collectionName}</span>
          <span class="block truncate text-[13px] text-muted">
            <Highlight text={article.excerpt} query={query} />
          </span>
        </a>
      ))}
      {results.length > MAX_SUGGESTIONS ? (
        <a
          role="option"
          aria-selected="false"
          href={pageLink(helpCentrePaths.search(query))}
          class={`${suggestionClasses} text-[13px] font-semibold text-brand-ink`}
        >
          {t("search.seeAll", { count: results.length })}
        </a>
      ) : null}
    </div>
  );
}
