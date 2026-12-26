import type { Child } from "hono/jsx";
import { helpCentrePaths } from "../../shared/help-centre";
import { cx } from "../../web/lib/cx";
import stylesheet from "./help-centre.css?url";
import { Icon, MessageCircle } from "./icons";
import { pageLink, type PageContext } from "./page-context";
import { ButtonLink, pageWidthClass, WarningCallout, WorkspaceLogo, type PageWidth } from "./ui";

/**
 * The help centre's frame: no agent shell, the workspace's name, colour and
 * logo, and Contact us. It is customer-facing, like the widget: always light
 * and coloured with the workspace's brand colour (data-customer-facing and
 * --es-accent, which tokens.css mixes every tint from).
 */

export interface PageMeta {
  /** The page's own title. The help centre's title is added after it, except on the home page (null). */
  title: string | null;
  description: string;
  /** From helpCentrePaths, for the canonical address. */
  path: string;
  /** Search results and missing pages ask search engines not to list them. */
  noIndex?: boolean;
}

/** The page's <head>: title, description, canonical address and the stylesheet. Crawlers read all of it without JavaScript. */
function Head({ page, meta }: { page: PageContext; meta: PageMeta }) {
  let fullTitle = page.site.title;
  if (meta.title !== null) {
    fullTitle = `${meta.title} | ${page.site.title}`;
  }
  const noIndex = meta.noIndex === true || page.preview;
  return (
    <head>
      <meta charset="utf-8" />
      <meta name="viewport" content="width=device-width, initial-scale=1" />
      <title>{fullTitle}</title>
      <meta name="description" content={meta.description} />
      <link rel="canonical" href={`${page.site.url}${meta.path}`} />
      {noIndex ? <meta name="robots" content="noindex" /> : null}
      <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
      <link rel="stylesheet" href={stylesheet} />
    </head>
  );
}

/** The whole page, coloured with the brand colour. */
export function Document({ page, meta, children }: { page: PageContext; meta: PageMeta; children: Child }) {
  return (
    <html lang={page.language}>
      <Head page={page} meta={meta} />
      <body>
        <div data-customer-facing="" style={`--es-accent: ${page.site.brandColor}`} class="flex min-h-dvh flex-col bg-paper text-text">
          {children}
        </div>
      </body>
    </html>
  );
}

/** A page with no help centre to dress it: the default colours, and kept out of search engines. */
export function BareDocument({ title, children }: { title: string; children: Child }) {
  return (
    <html lang="en">
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>{title}</title>
        <meta name="robots" content="noindex" />
        <link rel="stylesheet" href={stylesheet} />
      </head>
      <body>
        <div data-customer-facing="" class="flex min-h-dvh flex-col bg-paper text-text">
          {children}
        </div>
      </body>
    </html>
  );
}

/** "Preview: your help centre is off", above the header while an agent previews it. */
function PreviewBanner({ page }: { page: PageContext }) {
  return (
    <div class="mx-auto w-full max-w-5xl px-6 py-4 max-md:px-4">
      <WarningCallout title={page.t("site.previewTitle")}>{page.t("site.previewBody")}</WarningCallout>
    </div>
  );
}

/** The header: logo and title back to the home page, and Contact us when it's on. */
function Header({ page, width }: { page: PageContext; width: PageWidth }) {
  const { site, t } = page;
  return (
    <header class="bg-brand-500 text-white">
      <div class={cx("mx-auto flex items-center justify-between gap-4 px-6 py-4 max-md:px-4", pageWidthClass[width])}>
        <a href={pageLink(page, helpCentrePaths.home)} class="flex min-w-0 items-center gap-3 rounded-control">
          <WorkspaceLogo name={site.workspaceName} logoUrl={site.logoUrl} brandColor={site.brandColor} />
          <span class="truncate text-[15px] font-semibold">{site.title}</span>
        </a>
        {site.contactUs ? (
          <ButtonLink href={pageLink(page, helpCentrePaths.contact())} size="small" icon={<Icon icon={MessageCircle} className="size-4" />}>
            {t("contact.open")}
          </ButtonLink>
        ) : null}
      </div>
    </header>
  );
}

interface HelpCentrePageProps {
  page: PageContext;
  meta: PageMeta;
  /** How wide the header is, to line up with the page under it. */
  width?: PageWidth;
  children: Child;
}

/** Every open page: the preview banner when previewing, the header, then the page. */
export function HelpCentrePage({ page, meta, width = "standard", children }: HelpCentrePageProps) {
  return (
    <Document page={page} meta={meta}>
      {page.preview ? <PreviewBanner page={page} /> : null}
      <Header page={page} width={width} />
      <main class="flex-1">{children}</main>
    </Document>
  );
}
