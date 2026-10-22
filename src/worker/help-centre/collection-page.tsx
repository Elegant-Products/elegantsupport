import { helpCentrePaths } from "../../shared/help-centre";
import type { HelpCentreCollectionPage } from "../../shared/types";
import { BookOpen, Icon } from "./icons";
import { HelpCentrePage } from "./layout";
import type { PageContext } from "./page-context";
import { ArticleList, Breadcrumbs, SearchBox } from "./parts";
import { BrandBand, Card, CollectionIcon, EmptyState, PageFrame } from "./ui";

/** /collections/:slug: one collection's articles, most read first. */
export function CollectionPage({ page, content }: { page: PageContext; content: HelpCentreCollectionPage }) {
  const { site, t } = page;
  const collection = content.collection;
  const path = helpCentrePaths.collection(collection.slug);
  return (
    <HelpCentrePage page={page} meta={{ title: collection.name, description: collection.description, path }}>
      <BrandBand>
        <SearchBox page={page} />
      </BrandBand>
      <PageFrame>
        <Breadcrumbs
          page={page}
          crumbs={[
            { name: site.title, path: helpCentrePaths.home },
            { name: collection.name, path },
          ]}
        />
        <div class="flex items-start gap-4">
          <CollectionIcon icon={collection.icon} size="large" />
          <div class="flex min-w-0 flex-col gap-1">
            <h1 class="text-xl font-semibold tracking-tight text-ink">{collection.name}</h1>
            <p class="text-muted">{collection.description}</p>
            <p class="text-[13px] text-faint">{t("collection.count", { count: collection.articleCount })}</p>
          </div>
        </div>
        {content.articles.length === 0 ? (
          <Card>
            <EmptyState icon={<Icon icon={BookOpen} className="size-5" />} title={t("collection.emptyTitle")} body={t("collection.emptyBody")} />
          </Card>
        ) : (
          <ArticleList page={page} articles={content.articles} />
        )}
      </PageFrame>
    </HelpCentrePage>
  );
}
