import { helpCentrePaths } from "../../shared/help-centre";
import type { HelpCentreArticleSummary, HelpCentreCollectionPage, HelpCentreMenuCollection } from "../../shared/types";
import { BrowsePage } from "./browse-layout";
import { BookOpen, FileText, Icon } from "./icons";
import { pageLink, type PageContext } from "./page-context";
import { EmptyState } from "./ui";

interface CollectionPageProps {
  page: PageContext;
  menu: HelpCentreMenuCollection[];
  content: HelpCentreCollectionPage;
}

/** /collections/:slug: one collection's articles, most read first, beside the side menu. */
export function CollectionPage({ page, menu, content }: CollectionPageProps) {
  const { site, t } = page;
  const collection = content.collection;
  const path = helpCentrePaths.collection(collection.slug);
  return (
    <BrowsePage
      page={page}
      meta={{ title: collection.name, description: collection.description, path }}
      menu={menu}
      openCollectionSlug={collection.slug}
      crumbs={[
        { name: site.title, path: helpCentrePaths.home },
        { name: collection.name, path },
      ]}
    >
      <header class="flex flex-col gap-2">
        <h1 class="text-3xl font-semibold tracking-tight text-balance text-ink">{collection.name}</h1>
        <p class="text-base text-muted">{collection.description}</p>
      </header>
      {content.articles.length === 0 ? (
        <EmptyState icon={<Icon icon={BookOpen} className="size-5" />} title={t("collection.emptyTitle")} body={t("collection.emptyBody")} />
      ) : (
        <ArticleRows page={page} articles={content.articles} />
      )}
    </BrowsePage>
  );
}

/** Each article as a row that is one link: its title, then its opening words. */
function ArticleRows({ page, articles }: { page: PageContext; articles: HelpCentreArticleSummary[] }) {
  return (
    <ul class="flex flex-col divide-y divide-line">
      {articles.map((article) => (
        <li>
          <a
            href={pageLink(page, helpCentrePaths.article(article.slug))}
            class="group flex items-start gap-3.5 rounded-control px-3 py-4 transition-colors duration-150 hover:bg-brand-50"
          >
            <Icon icon={FileText} className="mt-1 size-4 shrink-0 text-muted" />
            <span class="flex min-w-0 flex-col gap-1">
              <span class="text-base font-semibold text-ink group-hover:text-brand-ink">{article.title}</span>
              <span class="text-muted">{article.excerpt}</span>
            </span>
          </a>
        </li>
      ))}
    </ul>
  );
}
