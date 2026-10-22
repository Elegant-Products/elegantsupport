import { Link } from "react-router";
import { useTranslation } from "react-i18next";
import { BookOpen } from "lucide-react";
import type { HelpCentreCollection } from "../../shared/types";
import { Button } from "../components/button";
import { Card, PageFrame } from "../components/layout";
import { EmptyState } from "../components/states";
import { BrandBand } from "./brand-band";
import { CollectionIcon } from "./collection-icon";
import { useHelpCentre } from "./help-centre-context";
import { PageMeta } from "./page-meta";
import { helpCentreLink, helpCentrePaths } from "./paths";
import { SearchBox } from "./search-box";

/** The help centre's front page: a search hero, then a card for each collection. */
export function HelpCentreHomePage() {
  const { t } = useTranslation("helpCentre");
  const { site } = useHelpCentre();
  const description = site.intro === "" ? t("home.description", { name: site.workspaceName }) : site.intro;

  return (
    <>
      <PageMeta title={null} description={description} path={helpCentrePaths.home} />
      <BrandBand>
        {/* Headings take the ink colour from app.css, outside Tailwind's layers, so white needs the ! here. */}
        <h1 className="pt-4 text-2xl font-semibold tracking-tight text-white!">{t("home.heading")}</h1>
        {site.intro === "" ? null : <p className="max-w-xl text-white/85">{site.intro}</p>}
        <div className="mt-2 flex w-full justify-center">
          <SearchBox />
        </div>
      </BrandBand>
      <PageFrame>
        <section aria-labelledby="help-centre-collections" className="flex flex-col gap-4">
          <h2 id="help-centre-collections" className="text-[15px] font-semibold text-ink">
            {t("home.collections")}
          </h2>
          {site.collections.length === 0 ? <NoCollections /> : <CollectionGrid collections={site.collections} />}
        </section>
      </PageFrame>
    </>
  );
}

function CollectionGrid({ collections }: { collections: HelpCentreCollection[] }) {
  return (
    <ul className="grid grid-cols-1 gap-4 @xl:grid-cols-2 @4xl:grid-cols-3">
      {collections.map((collection) => (
        <li key={collection.id}>
          <CollectionCard collection={collection} />
        </li>
      ))}
    </ul>
  );
}

function CollectionCard({ collection }: { collection: HelpCentreCollection }) {
  const { t } = useTranslation("helpCentre");
  return (
    <Link
      to={helpCentreLink(helpCentrePaths.collection(collection.slug))}
      className="flex h-full flex-col gap-3 rounded-panel border border-line bg-surface p-5 transition-colors hover:border-brand-500"
    >
      <CollectionIcon icon={collection.icon} />
      <span className="flex flex-col gap-1">
        <span className="font-semibold text-ink">{collection.name}</span>
        <span className="text-[13px] text-muted">{collection.description}</span>
      </span>
      <span className="mt-auto text-xs text-faint">{t("collection.count", { count: collection.articleCount })}</span>
    </Link>
  );
}

function NoCollections() {
  const { t } = useTranslation("helpCentre");
  const { site, openContact } = useHelpCentre();
  const contactButton = site.contactUs ? <Button onClick={() => openContact("")}>{t("contact.open")}</Button> : undefined;
  return (
    <Card>
      <EmptyState icon={<BookOpen className="size-5" />} title={t("home.emptyTitle")} body={t("home.emptyBody")} action={contactButton} />
    </Card>
  );
}
