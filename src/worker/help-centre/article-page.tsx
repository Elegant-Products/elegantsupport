import { helpCentrePaths, MIN_HEADINGS_FOR_CONTENTS } from "../../shared/help-centre";
import type { HelpCentreArticle, HelpCentreMenuCollection } from "../../shared/types";
import { ArticleBody, parseArticle } from "./article-body";
import { BrowsePage } from "./browse-layout";
import { ImageViewer } from "./image-viewer";
import { formatDate, type PageContext } from "./page-context";
import { ArticleList, HelpfulVote, TableOfContents } from "./parts";
import { VideoPlayer } from "./video-player";
import type { HelpfulAnswer } from "./votes-cookie";

interface ArticlePageProps {
  page: PageContext;
  menu: HelpCentreMenuCollection[];
  article: HelpCentreArticle;
  /** How this reader answered "Was this helpful?", or null when they haven't. */
  answer: HelpfulAnswer | null;
}

/** /articles/:slug: the article beside the side menu, its contents when it's long, then "Was this helpful?" and related articles. */
export function ArticlePage({ page, menu, article, answer }: ArticlePageProps) {
  const { site, t } = page;
  const parsed = parseArticle(article.body);
  const path = helpCentrePaths.article(article.slug);
  const showContents = parsed.headings.length >= MIN_HEADINGS_FOR_CONTENTS;
  const dialogs = (
    <>
      <ImageViewer page={page} />
      <VideoPlayer page={page} />
    </>
  );

  return (
    <BrowsePage
      page={page}
      meta={{ title: article.title, description: article.excerpt, path }}
      menu={menu}
      openCollectionSlug={article.collectionSlug}
      crumbs={[
        { name: site.title, path: helpCentrePaths.home },
        { name: article.collectionName, path: helpCentrePaths.collection(article.collectionSlug) },
        { name: article.title, path },
      ]}
      after={dialogs}
    >
      <article class="flex min-w-0 flex-col gap-6">
        <header class="flex flex-col gap-3 border-b border-line pb-5">
          <h1 class="text-3xl font-semibold tracking-tight text-balance text-ink">{article.title}</h1>
          <p class="text-[13px] text-muted">
            {t("article.updated")} <time datetime={article.updatedAt}>{formatDate(page, article.updatedAt)}</time>
          </p>
        </header>
        {showContents ? <TableOfContents page={page} headings={parsed.headings} /> : null}
        <ArticleBody doc={parsed.doc} t={t} />
      </article>
      <HelpfulVote page={page} slug={article.slug} answer={answer} />
      {article.related.length > 0 ? (
        <section aria-labelledby="help-centre-related" class="flex flex-col gap-3">
          <h2 id="help-centre-related" class="text-[15px] font-semibold text-ink">
            {t("article.related")}
          </h2>
          <ArticleList page={page} articles={article.related} />
        </section>
      ) : null}
    </BrowsePage>
  );
}
