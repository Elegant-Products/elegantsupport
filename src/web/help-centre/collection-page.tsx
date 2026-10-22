import { useParams } from "react-router";
import { useTranslation } from "react-i18next";
import type { HelpCentreCollectionPage } from "../../shared/types";
import { BookOpen } from "lucide-react";
import { Card, LoadingCard, PageFrame } from "../components/layout";
import { EmptyState, SectionError, Skeleton } from "../components/states";
import { isNotFound } from "../lib/validation";
import { ArticleList } from "./article-list";
import { BrandBand } from "./brand-band";
import { Breadcrumbs } from "./breadcrumbs";
import { CollectionIcon } from "./collection-icon";
import { useHelpCentre } from "./help-centre-context";
import { HelpCentreNotFound } from "./not-found-page";
import { PageMeta } from "./page-meta";
import { helpCentrePaths } from "./paths";
import { useHelpCentreCollection } from "./queries";
import { SearchBox } from "./search-box";

/** /collections/:slug: one collection's articles, most read first. */
export function HelpCentreCollectionPage() {
  const { t } = useTranslation("helpCentre");
  const slug = useParams().slug ?? "";
  const page = useHelpCentreCollection(slug);

  if (!page.data && isNotFound(page.error)) {
    return <HelpCentreNotFound />;
  }
  return (
    <>
      <BrandBand>
        <SearchBox />
      </BrandBand>
      <PageFrame>
        {page.isPending ? (
          <div className="flex flex-col gap-4" aria-busy="true">
            <Skeleton className="h-4 w-48" />
            <Skeleton className="h-12 w-72" />
            <LoadingCard rows={4} />
          </div>
        ) : null}
        {page.isError && !page.data ? <SectionError what={t("collection.what")} onRetry={() => void page.refetch()} retrying={page.isFetching} /> : null}
        {page.data ? <CollectionContent page={page.data} /> : null}
      </PageFrame>
    </>
  );
}

function CollectionContent({ page }: { page: HelpCentreCollectionPage }) {
  const { t } = useTranslation("helpCentre");
  const { site } = useHelpCentre();
  const collection = page.collection;
  const path = helpCentrePaths.collection(collection.slug);

  return (
    <>
      <PageMeta title={collection.name} description={collection.description} path={path} />
      <Breadcrumbs
        crumbs={[
          { name: site.title, path: helpCentrePaths.home },
          { name: collection.name, path },
        ]}
      />
      <div className="flex items-start gap-4">
        <CollectionIcon icon={collection.icon} size="large" />
        <div className="flex min-w-0 flex-col gap-1">
          <h1 className="text-xl font-semibold tracking-tight text-ink">{collection.name}</h1>
          <p className="text-muted">{collection.description}</p>
          <p className="text-[13px] text-faint">{t("collection.count", { count: collection.articleCount })}</p>
        </div>
      </div>
      {page.articles.length === 0 ? (
        <Card>
          <EmptyState icon={<BookOpen className="size-5" />} title={t("collection.emptyTitle")} body={t("collection.emptyBody")} />
        </Card>
      ) : (
        <ArticleList articles={page.articles} />
      )}
    </>
  );
}
