import { helpCentrePaths } from "../../shared/help-centre";
import { SEARCH_MIN_LENGTH } from "../../shared/search";
import type { HelpCentreArticleSummary } from "../../shared/types";
import { Icon, SearchX } from "./icons";
import { HelpCentrePage } from "./layout";
import { pageLink, type PageContext } from "./page-context";
import { ArticleList, Breadcrumbs, SearchBox } from "./parts";
import { BrandBand, ButtonLink, Card, EmptyState, PageFrame } from "./ui";

interface SearchPageProps {
  page: PageContext;
  query: string;
  results: HelpCentreArticleSummary[];
}

/** /search?q=…: matching articles with the searched words marked, or a way forward when nothing matches. */
export function SearchPage({ page, query, results }: SearchPageProps) {
  const { site, t } = page;
  const path = helpCentrePaths.search(query);
  const meta = { title: t("search.pageTitle", { query }), description: t("search.pageDescription", { name: site.title }), path, noIndex: true };
  return (
    <HelpCentrePage page={page} meta={meta}>
      <BrandBand>
        <SearchBox page={page} query={query} />
      </BrandBand>
      <PageFrame>
        <Breadcrumbs
          page={page}
          crumbs={[
            { name: site.title, path: helpCentrePaths.home },
            { name: t("search.crumb"), path },
          ]}
        />
        <h1 class="sr-only">{t("search.crumb")}</h1>
        <SearchResults page={page} query={query} results={results} />
      </PageFrame>
    </HelpCentrePage>
  );
}

function SearchResults({ page, query, results }: SearchPageProps) {
  const { t } = page;
  if (query.length < SEARCH_MIN_LENGTH) {
    return (
      <Card>
        <EmptyState title={t("search.tooShortTitle")} body={t("search.tooShortBody")} />
      </Card>
    );
  }
  if (results.length === 0) {
    return <NoResults page={page} query={query} />;
  }
  return (
    <section aria-labelledby="help-centre-results" class="flex flex-col gap-4">
      <h2 id="help-centre-results" class="text-xl font-semibold tracking-tight text-ink">
        {t("search.resultsTitle", { count: results.length, query })}
      </h2>
      <ArticleList page={page} articles={results} query={query} showCollection />
    </section>
  );
}

/** Says what was searched for, then offers the collections and, when it's on, Contact us with the search already in the message. */
function NoResults({ page, query }: { page: PageContext; query: string }) {
  const { site, t } = page;
  const actions = (
    <div class="flex flex-wrap justify-center gap-2">
      <ButtonLink href={pageLink(page, helpCentrePaths.home)}>{t("search.browse")}</ButtonLink>
      {site.contactUs ? (
        <ButtonLink href={pageLink(page, helpCentrePaths.contact(query))} variant="primary">
          {t("contact.open")}
        </ButtonLink>
      ) : null}
    </div>
  );
  return (
    <Card>
      <EmptyState
        icon={<Icon icon={SearchX} className="size-5" />}
        title={t("search.noResultsTitle", { query })}
        body={t("search.noResultsBody")}
        action={actions}
      />
    </Card>
  );
}
