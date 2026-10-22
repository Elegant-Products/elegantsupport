import { useSearchParams } from "react-router";
import { useTranslation } from "react-i18next";
import { SearchX } from "lucide-react";
import type { HelpCentreArticleSummary } from "../../shared/types";
import { Button, ButtonLink } from "../components/button";
import { Card, LoadingCard, PageFrame } from "../components/layout";
import { EmptyState, SectionError } from "../components/states";
import { ArticleList } from "./article-list";
import { BrandBand } from "./brand-band";
import { Breadcrumbs } from "./breadcrumbs";
import { useHelpCentre } from "./help-centre-context";
import { PageMeta } from "./page-meta";
import { helpCentreLink, helpCentrePaths } from "./paths";
import { MIN_SEARCH_LENGTH, useHelpCentreSearch } from "./queries";
import { SearchBox } from "./search-box";

/** /search?q=…: matching articles with the searched words marked, or a way forward when nothing matches. */
export function HelpCentreSearchPage() {
  const { t } = useTranslation("helpCentre");
  const { site } = useHelpCentre();
  const [searchParams] = useSearchParams();
  const query = (searchParams.get("q") ?? "").trim();
  const results = useHelpCentreSearch(query);

  return (
    <>
      <PageMeta
        title={t("search.pageTitle", { query })}
        description={t("search.pageDescription", { name: site.title })}
        path={helpCentrePaths.search(query)}
        noIndex
      />
      <BrandBand>
        {/* A new search from the box remounts it with the new words. */}
        <SearchBox key={query} initialQuery={query} />
      </BrandBand>
      <PageFrame>
        <Breadcrumbs
          crumbs={[
            { name: site.title, path: helpCentrePaths.home },
            { name: t("search.crumb"), path: helpCentrePaths.search(query) },
          ]}
        />
        <h1 className="sr-only">{t("search.crumb")}</h1>
        <SearchResults query={query} results={results} />
      </PageFrame>
    </>
  );
}

interface SearchResultsProps {
  query: string;
  results: ReturnType<typeof useHelpCentreSearch>;
}

function SearchResults({ query, results }: SearchResultsProps) {
  const { t } = useTranslation("helpCentre");

  if (query.length < MIN_SEARCH_LENGTH) {
    return (
      <Card>
        <EmptyState title={t("search.tooShortTitle")} body={t("search.tooShortBody")} />
      </Card>
    );
  }
  if (results.isPending) {
    return <LoadingCard rows={4} />;
  }
  if (!results.data) {
    return <SectionError what={t("search.what")} onRetry={() => void results.refetch()} retrying={results.isFetching} />;
  }
  if (results.data.length === 0) {
    return <NoResults query={query} />;
  }
  return <ResultList query={query} articles={results.data} />;
}

function ResultList({ query, articles }: { query: string; articles: HelpCentreArticleSummary[] }) {
  const { t } = useTranslation("helpCentre");
  return (
    <section aria-labelledby="help-centre-results" className="flex flex-col gap-4">
      <h2 id="help-centre-results" className="text-xl font-semibold tracking-tight text-ink">
        {t("search.resultsTitle", { count: articles.length, query })}
      </h2>
      <ArticleList articles={articles} query={query} showCollection />
    </section>
  );
}

/** Says what was searched for, then offers the collections and, when it's on, Contact us with the search already in the message. */
function NoResults({ query }: { query: string }) {
  const { t } = useTranslation("helpCentre");
  const { site, openContact } = useHelpCentre();
  const actions = (
    <div className="flex flex-wrap justify-center gap-2">
      <ButtonLink to={helpCentreLink(helpCentrePaths.home)}>{t("search.browse")}</ButtonLink>
      {site.contactUs ? (
        <Button variant="primary" onClick={() => openContact(query)}>
          {t("contact.open")}
        </Button>
      ) : null}
    </div>
  );
  return (
    <Card>
      <EmptyState icon={<SearchX className="size-5" />} title={t("search.noResultsTitle", { query })} body={t("search.noResultsBody")} action={actions} />
    </Card>
  );
}
