import { HELP_CENTRE_ROUTE, helpCentrePaths, PREVIEW_PARAM } from "../../shared/help-centre";
import type { HelpCentreArticleSummary } from "../../shared/types";
import type { ArticleHeading } from "./article-body";
import { ChevronRight, Icon, Search, ThumbsDown, ThumbsUp } from "./icons";
import { pageLink, type PageContext } from "./page-context";
import { ButtonLink, fieldClasses, Highlight, RowList, SubmitButton } from "./ui";
import type { HelpfulAnswer } from "./votes-cookie";

/** Pieces several help-centre pages share. */

/** The search field at the top of every page. A plain GET form: searching opens the results page, with or without JavaScript. */
export function SearchBox({ page, query = "" }: { page: PageContext; query?: string }) {
  const { t } = page;
  return (
    <form role="search" method="get" action={`${HELP_CENTRE_ROUTE}/search`} class="flex w-full max-w-xl items-start gap-2">
      {page.preview ? <input type="hidden" name={PREVIEW_PARAM} value="1" /> : null}
      <div class="relative flex-1">
        <span class="pointer-events-none absolute inset-y-0 left-3 flex items-center text-muted">
          <Icon icon={Search} className="size-4" />
        </span>
        <input
          type="search"
          name="q"
          value={query}
          required
          aria-label={t("search.label")}
          placeholder={t("search.placeholder")}
          class={fieldClasses(false, "h-control pr-3 pl-9 text-sm")}
        />
      </div>
      <SubmitButton>{t("search.submit")}</SubmitButton>
    </form>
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

/** Articles as rows: the title as a link, then its opening words. */
export function ArticleList({ page, articles, query = "", showCollection = false }: ArticleListProps) {
  return (
    <RowList>
      {articles.map((article) => (
        <li class="flex flex-col gap-1 px-5 py-4">
          <a href={pageLink(page, helpCentrePaths.article(article.slug))} class="font-medium text-ink hover:text-brand-ink hover:underline">
            <Highlight text={article.title} query={query} />
          </a>
          <p class="text-[13px] text-muted">
            <Highlight text={article.excerpt} query={query} />
          </p>
          {showCollection ? <p class="text-xs text-faint">{article.collectionName}</p> : null}
        </li>
      ))}
    </RowList>
  );
}

/** "On this page": a link to each heading of a long article. `id` tells the two copies (narrow and wide layouts) apart. */
export function TableOfContents({ page, headings, id }: { page: PageContext; headings: ArticleHeading[]; id: string }) {
  return (
    <nav aria-labelledby={id} class="flex flex-col gap-2 rounded-panel border border-line bg-surface p-4">
      <h2 id={id} class="text-[13px] font-semibold text-ink">
        {page.t("article.contents")}
      </h2>
      <ol class="flex flex-col gap-1.5 text-[13px]">
        {headings.map((heading) => (
          <li class={heading.level === 3 ? "pl-3" : undefined}>
            <a href={`#${heading.id}`} class="text-muted hover:text-brand-ink hover:underline">
              {heading.text}
            </a>
          </li>
        ))}
      </ol>
    </nav>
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
