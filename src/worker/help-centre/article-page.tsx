import { helpCentrePaths, MIN_HEADINGS_FOR_CONTENTS } from "../../shared/help-centre";
import type { HelpCentreArticle } from "../../shared/types";
import { ArticleBody, parseArticle } from "./article-body";
import { ImageViewer } from "./image-viewer";
import { HelpCentrePage } from "./layout";
import { formatDate, type PageContext } from "./page-context";
import { ArticleList, Breadcrumbs, HelpfulVote, SearchBox, TableOfContents } from "./parts";
import { BrandBand, PageFrame } from "./ui";
import { VideoPlayer } from "./video-player";
import type { HelpfulAnswer } from "./votes-cookie";

interface ArticlePageProps {
  page: PageContext;
  article: HelpCentreArticle;
  /** How this reader answered "Was this helpful?", or null when they haven't. */
  answer: HelpfulAnswer | null;
}

/** /articles/:slug: the article in a readable column, its contents when it's long, then "Was this helpful?" and related articles. */
export function ArticlePage({ page, article, answer }: ArticlePageProps) {
  const { site, t } = page;
  const parsed = parseArticle(article.body);
  const path = helpCentrePaths.article(article.slug);
  const showContents = parsed.headings.length >= MIN_HEADINGS_FOR_CONTENTS;

  return (
    <HelpCentrePage page={page} meta={{ title: article.title, description: article.excerpt, path }}>
      <BrandBand>
        <SearchBox page={page} />
      </BrandBand>
      <PageFrame>
        <Breadcrumbs
          page={page}
          crumbs={[
            { name: site.title, path: helpCentrePaths.home },
            { name: article.collectionName, path: helpCentrePaths.collection(article.collectionSlug) },
            { name: article.title, path },
          ]}
        />
        <div class="grid grid-cols-1 items-start gap-8 @4xl:grid-cols-[minmax(0,1fr)_240px]">
          <article class="flex max-w-2xl min-w-0 flex-col gap-6">
            <header class="flex flex-col gap-2">
              <h1 class="text-2xl font-semibold tracking-tight text-balance text-ink">{article.title}</h1>
              <p class="text-[13px] text-muted">
                {t("article.updated")} <time datetime={article.updatedAt}>{formatDate(page, article.updatedAt)}</time>
              </p>
            </header>
            {showContents ? (
              <div class="@4xl:hidden">
                <TableOfContents page={page} headings={parsed.headings} id="help-centre-contents" />
              </div>
            ) : null}
            <ArticleBody doc={parsed.doc} t={t} />
            <HelpfulVote page={page} slug={article.slug} answer={answer} />
            {article.related.length > 0 ? (
              <section aria-labelledby="help-centre-related" class="flex flex-col gap-3">
                <h2 id="help-centre-related" class="text-[15px] font-semibold text-ink">
                  {t("article.related")}
                </h2>
                <ArticleList articles={article.related} />
              </section>
            ) : null}
          </article>
          {showContents ? (
            <aside class="sticky top-6 hidden @4xl:block">
              <TableOfContents page={page} headings={parsed.headings} id="help-centre-contents-side" />
            </aside>
          ) : null}
        </div>
      </PageFrame>
      <ImageViewer page={page} />
      <VideoPlayer page={page} />
    </HelpCentrePage>
  );
}
