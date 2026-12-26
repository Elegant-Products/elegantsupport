import type { Child } from "hono/jsx";
import { helpCentrePaths } from "../../shared/help-centre";
import type { HelpCentreMenuCollection } from "../../shared/types";
import { ChevronRight, Icon } from "./icons";
import { HelpCentrePage, type PageMeta } from "./layout";
import { pageLink, type PageContext } from "./page-context";
import { Breadcrumbs, SearchBox, type Crumb } from "./parts";
import { PageFrame } from "./ui";

interface BrowsePageProps {
  page: PageContext;
  meta: PageMeta;
  /** Every collection and its articles, for the side menu. */
  menu: HelpCentreMenuCollection[];
  /** The collection being read, which starts open in the side menu. */
  openCollectionSlug: string;
  crumbs: Crumb[];
  /** What follows the white card, e.g. the image viewer. */
  after?: Child;
  children: Child;
}

/**
 * The frame collection and article pages share: the search box and the side
 * menu on the left, the page itself in a white card. On a phone the order is
 * search, page, menu.
 */
export function BrowsePage({ page, meta, menu, openCollectionSlug, crumbs, after, children }: BrowsePageProps) {
  return (
    <HelpCentrePage page={page} meta={meta} width="wide">
      <PageFrame width="wide">
        <div class="grid grid-cols-1 items-start gap-x-8 gap-y-4 @4xl:grid-cols-[17rem_minmax(0,1fr)] @4xl:grid-rows-[auto_1fr]">
          <SearchBox page={page} compact />
          <div class="flex min-w-0 flex-col gap-6 rounded-panel border border-line bg-surface p-10 max-md:p-5 @4xl:col-start-2 @4xl:row-span-2 @4xl:row-start-1">
            <Breadcrumbs page={page} crumbs={crumbs} />
            {children}
            <StillStuck page={page} />
          </div>
          <SideMenu page={page} menu={menu} openCollectionSlug={openCollectionSlug} currentPath={meta.path} />
        </div>
      </PageFrame>
      {after}
    </HelpCentrePage>
  );
}

interface SideMenuProps {
  page: PageContext;
  menu: HelpCentreMenuCollection[];
  openCollectionSlug: string;
  currentPath: string;
}

/** Every collection as a toggle with its articles inside. Native <details>, so it opens and closes without JavaScript. */
function SideMenu({ page, menu, openCollectionSlug, currentPath }: SideMenuProps) {
  const { t } = page;
  return (
    <nav
      aria-label={t("menu.label")}
      class="flex flex-col divide-y divide-line rounded-panel border border-line bg-surface px-4 py-1 @4xl:sticky @4xl:top-6 @4xl:max-h-[calc(100dvh-3rem)] @4xl:overflow-y-auto"
    >
      <a href={pageLink(page, helpCentrePaths.home)} class="py-3 text-[13px] font-semibold text-brand-ink hover:underline">
        {t("menu.home")}
      </a>
      {menu.map((collection) => (
        <details class="group" open={collection.slug === openCollectionSlug}>
          <summary class="flex cursor-pointer list-none items-center justify-between gap-3 py-3 font-semibold text-ink [&::-webkit-details-marker]:hidden">
            {collection.name}
            <Icon icon={ChevronRight} className="size-4 shrink-0 text-muted transition-transform duration-150 group-open:rotate-90" />
          </summary>
          <ul class="flex flex-col gap-0.5 pb-3">
            {collection.articles.map((article) => (
              <li>
                <MenuLink page={page} path={helpCentrePaths.article(article.slug)} title={article.title} currentPath={currentPath} />
              </li>
            ))}
          </ul>
        </details>
      ))}
    </nav>
  );
}

function MenuLink({ page, path, title, currentPath }: { page: PageContext; path: string; title: string; currentPath: string }) {
  if (path === currentPath) {
    return (
      <a href={pageLink(page, path)} aria-current="page" class="block rounded-control bg-brand-50 px-3 py-1.5 text-[13px] font-semibold text-brand-ink">
        {title}
      </a>
    );
  }
  return (
    <a
      href={pageLink(page, path)}
      class="block rounded-control px-3 py-1.5 text-[13px] text-muted transition-colors duration-150 hover:bg-brand-50 hover:text-brand-ink"
    >
      {title}
    </a>
  );
}

/** The note at the end of the card, when the help centre shows Contact us. */
function StillStuck({ page }: { page: PageContext }) {
  const { site, t } = page;
  if (!site.contactUs) {
    return null;
  }
  return (
    <p class="rounded-panel bg-brand-50 px-5 py-4 text-[13px] text-muted">
      <strong class="font-semibold text-ink">{t("stuck.question")}</strong>{" "}
      <a href={pageLink(page, helpCentrePaths.contact())} class="font-semibold text-brand-ink underline underline-offset-2">
        {t("contact.open")}
      </a>{" "}
      {t("stuck.advice")}
    </p>
  );
}
