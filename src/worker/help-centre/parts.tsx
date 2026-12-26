import { helpCentrePaths } from "../../shared/help-centre";
import type { HelpCentreArticleSummary } from "../../shared/types";
import { cx } from "../../web/lib/cx";
import type { ArticleHeading } from "./article-body";
import { ChevronRight, Icon, Search, ThumbsDown, ThumbsUp, X } from "./icons";
import { pageLink, type PageContext } from "./page-context";
import { ButtonLink, Highlight, Mark, RowList, SubmitButton } from "./ui";
import type { HelpfulAnswer } from "./votes-cookie";

/** Pieces several help-centre pages share. */

const SEARCH_RESULTS_ID = "help-centre-suggestions";
/** The results page. The form adds the words as ?q=. */
const SEARCH_PATH = "/search";

/**
 * The search field on every page. Matching articles drop down under it while
 * someone types (/help-centre/search.js). It is a plain GET form, so Enter opens
 * the results page, with or without JavaScript. `compact` is the smaller one
 * above the side menu; its matches open wider than the field.
 */
export function SearchBox({ page, query = "", compact = false }: { page: PageContext; query?: string; compact?: boolean }) {
  const { t } = page;
  return (
    <form
      role="search"
      method="get"
      action={pageLink(page, SEARCH_PATH)}
      data-live-search=""
      data-index-url={pageLink(page, helpCentrePaths.searchIndex)}
      data-one-result={t("search.oneResult")}
      data-many-results={t("search.manyResults", { total: "{count}" })}
      data-no-results={t("search.noResultsTitle", { query: "{query}" })}
      data-searching={t("search.searching")}
      data-failed={t("search.failed")}
      class={cx("relative w-full text-left text-text", compact ? null : "max-w-xl")}
    >
      <div
        class={cx(
          "flex items-center gap-2.5 rounded-full border border-line-strong bg-surface pr-1.5 pl-4 transition-[border-color,box-shadow] duration-150 focus-within:border-brand-500 focus-within:shadow-focus",
          compact ? "h-11" : "h-13",
        )}
      >
        <Icon icon={Search} className="size-4 shrink-0 text-muted" />
        <input
          type="search"
          name="q"
          value={query}
          required
          autocomplete="off"
          spellcheck={false}
          role="combobox"
          aria-autocomplete="list"
          aria-expanded="false"
          aria-controls={SEARCH_RESULTS_ID}
          aria-label={t("search.label")}
          placeholder={t("search.placeholder")}
          data-search-input=""
          class="h-full min-w-0 flex-1 bg-transparent text-ink placeholder:text-muted focus-visible:shadow-none [&::-webkit-search-cancel-button]:hidden"
        />
        <button
          type="button"
          hidden
          data-search-clear=""
          aria-label={t("search.clear")}
          title={t("search.clear")}
          class="inline-flex size-8 shrink-0 items-center justify-center rounded-full text-muted hover:bg-sunken hover:text-ink"
        >
          <Icon icon={X} className="size-4" />
        </button>
      </div>
      <div
        hidden
        data-search-panel=""
        class={cx(
          "absolute top-full left-0 z-10 mt-2 max-h-[min(28rem,70dvh)] overflow-y-auto rounded-panel border border-line bg-surface p-2 shadow-modal",
          compact ? "w-full @4xl:w-[28rem]" : "w-full",
        )}
      >
        <p data-search-status="" aria-live="polite" class="px-3 pt-1.5 pb-1 text-xs font-semibold text-muted" />
        <div id={SEARCH_RESULTS_ID} role="listbox" aria-label={t("search.crumb")} data-search-list="" />
      </div>
      <SearchMatchTemplates page={page} />
      <script src="/help-centre/search.js" defer />
    </form>
  );
}

const matchClasses = "block rounded-control px-3 py-2.5 hover:bg-brand-50 aria-selected:bg-brand-50";

/** What the live search copies for each match, for a marked word and for the link to every result. */
function SearchMatchTemplates({ page }: { page: PageContext }) {
  return (
    <>
      <template data-search-match="">
        <a role="option" aria-selected="false" class={matchClasses}>
          <span data-match-title="" class="block font-semibold text-ink" />
          <span data-match-collection="" class="block text-xs text-brand-ink" />
          <span data-match-excerpt="" class="block truncate text-[13px] text-muted" />
        </a>
      </template>
      <template data-search-mark="">
        <Mark />
      </template>
      <template data-search-see-all="">
        <a role="option" aria-selected="false" class={cx(matchClasses, "text-[13px] font-semibold text-brand-ink")}>
          {page.t("search.seeAll", { total: "{count}" })}
        </a>
      </template>
    </>
  );
}

export interface Crumb {
  name: string;
  /** From helpCentrePaths. */
  path: string;
}

/** Search engines read the trail from structured data; a "<" in a title can't end the script early. */
function breadcrumbJson(crumbs: Crumb[], baseUrl: string): string {
  const items = [];
  let position = 1;
  for (const crumb of crumbs) {
    items.push({ "@type": "ListItem", position, name: crumb.name, item: `${baseUrl}${crumb.path}` });
    position += 1;
  }
  const json = JSON.stringify({ "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: items });
  return json.replace(/</g, "\\u003c");
}

/** Home › Collection › Article. The last crumb is the current page. Also written as structured data. */
export function Breadcrumbs({ page, crumbs }: { page: PageContext; crumbs: Crumb[] }) {
  const lastIndex = crumbs.length - 1;
  const items = [];
  for (let index = 0; index < crumbs.length; index += 1) {
    const crumb = crumbs[index];
    items.push(
      <li class="flex min-w-0 items-center gap-1">
        {index > 0 ? <Icon icon={ChevronRight} className="size-3.5 shrink-0" /> : null}
        {index === lastIndex ? (
          <span aria-current="page" class="text-ink">
            {crumb.name}
          </span>
        ) : (
          <a href={pageLink(page, crumb.path)} class="hover:text-brand-ink hover:underline">
            {crumb.name}
          </a>
        )}
      </li>,
    );
  }
  return (
    <nav aria-label={page.t("breadcrumbs")}>
      <ol class="flex flex-wrap items-center gap-1 text-[13px] text-muted">{items}</ol>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: breadcrumbJson(crumbs, page.site.url) }} />
    </nav>
  );
}

interface ArticleListProps {
  page: PageContext;
  articles: HelpCentreArticleSummary[];
  /** On the search page, the words to mark in each title and excerpt. */
  query?: string;
  /** Search results say which collection each article is in. */
  showCollection?: boolean;
}

/** Articles as rows, each one link: its title, then its opening words. */
export function ArticleList({ page, articles, query = "", showCollection = false }: ArticleListProps) {
  return (
    <RowList>
      {articles.map((article) => (
        <li class="group">
          <a
            href={pageLink(page, helpCentrePaths.article(article.slug))}
            class="flex flex-col gap-1 px-5 py-4 transition-colors duration-150 group-first:rounded-t-panel group-last:rounded-b-panel hover:bg-brand-50"
          >
            <span class="font-medium text-ink [a:hover>&]:text-brand-ink">
              <Highlight text={article.title} query={query} />
            </span>
            <span class="text-[13px] text-muted">
              <Highlight text={article.excerpt} query={query} />
            </span>
            {showCollection ? <span class="text-xs text-faint">{article.collectionName}</span> : null}
          </a>
        </li>
      ))}
    </RowList>
  );
}

/** "On this page": a link to each heading of a long article, closed until it's opened. */
export function TableOfContents({ page, headings }: { page: PageContext; headings: ArticleHeading[] }) {
  return (
    <details class="group rounded-panel border border-line px-5">
      <summary class="flex cursor-pointer list-none items-center justify-between gap-3 py-3 text-[13px] font-semibold text-ink [&::-webkit-details-marker]:hidden">
        {page.t("article.contents")}
        <Icon icon={ChevronRight} className="size-4 shrink-0 text-muted transition-transform duration-150 group-open:rotate-90" />
      </summary>
      <ol class="flex flex-col gap-1.5 pb-4 text-[13px]">
        {headings.map((heading) => (
          <li class={heading.level === 3 ? "pl-3" : undefined}>
            <a href={`#${heading.id}`} class="text-muted hover:text-brand-ink hover:underline">
              {heading.text}
            </a>
          </li>
        ))}
      </ol>
    </details>
  );
}

const VOTE_ID = "vote";

/**
 * "Was this helpful? Yes / No" under an article: a small form, so it works
 * without JavaScript. Once this browser has answered, it says thanks instead;
 * a No offers Contact us, when the help centre shows it.
 */
export function HelpfulVote({ page, slug, answer }: { page: PageContext; slug: string; answer: HelpfulAnswer | null }) {
  const { t, site } = page;
  if (answer === "yes") {
    return (
      <div id={VOTE_ID} role="status" class="rounded-panel border border-line bg-surface p-4 text-[13px] text-ink">
        {t("vote.thanks")}
      </div>
    );
  }
  if (answer === "no") {
    return (
      <div id={VOTE_ID} role="status" class="flex flex-wrap items-center justify-between gap-3 rounded-panel border border-line bg-surface p-4">
        <p class="text-[13px] text-ink">{t("vote.sorry")}</p>
        {site.contactUs ? (
          <ButtonLink href={pageLink(page, helpCentrePaths.contact())} size="small" variant="primary">
            {t("contact.open")}
          </ButtonLink>
        ) : null}
      </div>
    );
  }
  return (
    <form
      id={VOTE_ID}
      method="post"
      action={pageLink(page, `${helpCentrePaths.article(slug)}/vote`)}
      class="flex flex-wrap items-center justify-between gap-3 rounded-panel border border-line bg-surface p-4"
    >
      <p id="help-centre-vote" class="text-[13px] font-medium text-ink">
        {t("vote.question")}
      </p>
      <div role="group" aria-labelledby="help-centre-vote" class="flex gap-2">
        <SubmitButton name="helpful" value="yes" size="small" icon={<Icon icon={ThumbsUp} className="size-4" />}>
          {t("vote.yes")}
        </SubmitButton>
        <SubmitButton name="helpful" value="no" size="small" icon={<Icon icon={ThumbsDown} className="size-4" />}>
          {t("vote.no")}
        </SubmitButton>
      </div>
    </form>
  );
}
