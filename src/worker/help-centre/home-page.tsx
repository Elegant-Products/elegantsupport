import { helpCentrePaths } from "../../shared/help-centre";
import type { HelpCentreCollection } from "../../shared/types";
import { BookOpen, Icon } from "./icons";
import { HelpCentrePage } from "./layout";
import { pageLink, type PageContext } from "./page-context";
import { SearchBox } from "./parts";
import { BrandBand, ButtonLink, Card, CollectionIcon, EmptyState, PageFrame } from "./ui";

/** The help centre's front page: a search hero, then a card for each collection. */
export function HomePage({ page }: { page: PageContext }) {
  const { site, t } = page;
  let description = site.intro;
  if (description === "") {
    description = t("home.description", { name: site.workspaceName });
  }
  return (
    <HelpCentrePage page={page} meta={{ title: null, description, path: helpCentrePaths.home }}>
      <BrandBand>
        {/* Headings take the ink colour from design-base.css, outside Tailwind's layers, so white needs the ! here. */}
        <h1 class="pt-4 text-2xl font-semibold tracking-tight text-white!">{t("home.heading")}</h1>
        {site.intro === "" ? null : <p class="max-w-xl text-white/85">{site.intro}</p>}
        <div class="mt-2 flex w-full justify-center">
          <SearchBox page={page} />
        </div>
      </BrandBand>
      <PageFrame>
        <section aria-labelledby="help-centre-collections" class="flex flex-col gap-4">
          <h2 id="help-centre-collections" class="text-[15px] font-semibold text-ink">
            {t("home.collections")}
          </h2>
          {site.collections.length === 0 ? <NoCollections page={page} /> : <CollectionGrid page={page} collections={site.collections} />}
        </section>
      </PageFrame>
    </HelpCentrePage>
  );
}

function CollectionGrid({ page, collections }: { page: PageContext; collections: HelpCentreCollection[] }) {
  return (
    <ul class="grid grid-cols-1 gap-4 @xl:grid-cols-2 @4xl:grid-cols-3">
      {collections.map((collection) => (
        <li>
          <a
            href={pageLink(page, helpCentrePaths.collection(collection.slug))}
            class="flex h-full flex-col gap-3 rounded-panel border border-line bg-surface p-5 transition-colors hover:border-brand-500"
          >
            <CollectionIcon icon={collection.icon} />
            <span class="flex flex-col gap-1">
              <span class="font-semibold text-ink">{collection.name}</span>
              <span class="text-[13px] text-muted">{collection.description}</span>
            </span>
            <span class="mt-auto text-xs text-faint">{page.t("collection.count", { count: collection.articleCount })}</span>
          </a>
        </li>
      ))}
    </ul>
  );
}

function NoCollections({ page }: { page: PageContext }) {
  const { site, t } = page;
  let contact = null;
  if (site.contactUs) {
    contact = <ButtonLink href={pageLink(page, helpCentrePaths.contact())}>{t("contact.open")}</ButtonLink>;
  }
  return (
    <Card>
      <EmptyState icon={<Icon icon={BookOpen} className="size-5" />} title={t("home.emptyTitle")} body={t("home.emptyBody")} action={contact} />
    </Card>
  );
}
