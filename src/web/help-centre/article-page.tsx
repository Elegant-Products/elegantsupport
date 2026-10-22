import { useMemo } from "react";
import { useParams } from "react-router";
import { useTranslation } from "react-i18next";
import type { HelpCentreArticle } from "../../shared/types";
import { PageFrame } from "../components/layout";
import { SectionError, Skeleton } from "../components/states";
import { formatDate } from "../lib/format";
import { isNotFound } from "../lib/validation";
import { ArticleBody, parseArticle } from "./article-body";
import { ArticleList } from "./article-list";
import { BrandBand } from "./brand-band";
import { Breadcrumbs } from "./breadcrumbs";
import { useHelpCentre } from "./help-centre-context";
import { HelpfulVote } from "./helpful-vote";
import { HelpCentreNotFound } from "./not-found-page";
import { PageMeta } from "./page-meta";
import { helpCentrePaths } from "./paths";
import { useHelpCentreArticle } from "./queries";
import { SearchBox } from "./search-box";
import { MIN_HEADINGS_FOR_CONTENTS, TableOfContents } from "./table-of-contents";

/** /articles/:slug: the article in a readable column, its contents when it's long, then "Was this helpful?" and related articles. */
export function HelpCentreArticlePage() {
  const { t } = useTranslation("helpCentre");
  const slug = useParams().slug ?? "";
  const article = useHelpCentreArticle(slug);

  if (!article.data && isNotFound(article.error)) {
    return <HelpCentreNotFound />;
  }
  return (
    <>
      <BrandBand>
        <SearchBox />
      </BrandBand>
      <PageFrame>
        {article.isPending ? (
          <div className="flex max-w-2xl flex-col gap-4" aria-busy="true">
            <Skeleton className="h-4 w-56" />
            <Skeleton className="h-8 w-3/4" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-2/3" />
          </div>
        ) : null}
        {article.isError && !article.data ? (
          <SectionError what={t("article.what")} onRetry={() => void article.refetch()} retrying={article.isFetching} />
        ) : null}
        {article.data ? <ArticleContent key={article.data.id} article={article.data} /> : null}
      </PageFrame>
    </>
  );
}

function ArticleContent({ article }: { article: HelpCentreArticle }) {
  const { t } = useTranslation("helpCentre");
  const { site } = useHelpCentre();
  const parsed = useMemo(() => parseArticle(article.body), [article.body]);
  const path = helpCentrePaths.article(article.slug);
  const showContents = parsed.headings.length >= MIN_HEADINGS_FOR_CONTENTS;

  return (
    <>
      <PageMeta title={article.title} description={article.excerpt} path={path} />
      <Breadcrumbs
        crumbs={[
          { name: site.title, path: helpCentrePaths.home },
          { name: article.collectionName, path: helpCentrePaths.collection(article.collectionSlug) },
          { name: article.title, path },
        ]}
      />
      <div className="grid grid-cols-1 items-start gap-8 @4xl:grid-cols-[minmax(0,1fr)_240px]">
        <article className="flex max-w-2xl min-w-0 flex-col gap-6">
          <header className="flex flex-col gap-2">
            <h1 className="text-2xl font-semibold tracking-tight text-balance text-ink">{article.title}</h1>
            <p className="text-[13px] text-muted">
              {t("article.updated")} <time dateTime={article.updatedAt}>{formatDate(article.updatedAt)}</time>
            </p>
          </header>
          {showContents ? (
            <div className="@4xl:hidden">
              <TableOfContents headings={parsed.headings} />
            </div>
          ) : null}
          <ArticleBody doc={parsed.doc} />
          <HelpfulVote articleId={article.id} />
          {article.related.length > 0 ? (
            <section aria-labelledby="help-centre-related" className="flex flex-col gap-3">
              <h2 id="help-centre-related" className="text-[15px] font-semibold text-ink">
                {t("article.related")}
              </h2>
              <ArticleList articles={article.related} />
            </section>
          ) : null}
        </article>
        {showContents ? (
          <aside className="sticky top-6 hidden @4xl:block">
            <TableOfContents headings={parsed.headings} />
          </aside>
        ) : null}
      </div>
    </>
  );
}
