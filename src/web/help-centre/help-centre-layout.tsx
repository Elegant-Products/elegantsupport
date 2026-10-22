import { useState, type CSSProperties, type ReactNode } from "react";
import { Link, Outlet, useSearchParams } from "react-router";
import { useTranslation } from "react-i18next";
import { EyeOff, MessageCircle } from "lucide-react";
import type { HelpCentreSite } from "../../shared/types";
import { Button } from "../components/button";
import { Callout } from "../components/callout";
import { Card, PageFrame } from "../components/layout";
import { EmptyState, SectionError, Skeleton } from "../components/states";
import { initials } from "../lib/format";
import { ContactPanel } from "./contact-panel";
import { useDocumentTitle } from "./page-meta";
import type { HelpCentreContext } from "./help-centre-context";
import { helpCentreLink, helpCentrePaths, PREVIEW_PARAM } from "./paths";
import { useHelpCentreSite } from "./queries";

/**
 * The public help centre's frame: no agent shell, the workspace's name,
 * colour and logo, and Contact us. The dummy serves it at /help; production
 * serves the same pages at the workspace's help-centre host (the custom
 * domain on cloud, or wherever a self-hosted install serves /help).
 *
 * It is customer-facing, like the widget: always light and coloured with the
 * workspace's brand colour, whatever the agent's own theme in this browser.
 */
export function HelpCentreLayout() {
  const { t } = useTranslation("helpCentre");
  const site = useHelpCentreSite();
  const [searchParams] = useSearchParams();
  // Read once: the preview stays on while the agent clicks around.
  const [preview] = useState(() => searchParams.has(PREVIEW_PARAM));

  if (site.isPending) {
    return (
      <CustomerFacing brandColor={null}>
        <div className="h-16 bg-sunken" />
        <PageFrame>
          <div className="flex flex-col gap-4" aria-busy="true">
            <Skeleton className="mx-auto h-8 w-64" />
            <Skeleton className="mx-auto h-10 w-full max-w-xl" />
            <Skeleton className="mt-6 h-32 w-full" />
          </div>
        </PageFrame>
      </CustomerFacing>
    );
  }
  if (!site.data) {
    return (
      <CustomerFacing brandColor={null}>
        <PageFrame width="narrow">
          <SectionError what={t("site.what")} onRetry={() => void site.refetch()} retrying={site.isFetching} />
        </PageFrame>
      </CustomerFacing>
    );
  }
  if (!site.data.enabled && !preview) {
    return <TurnedOffPage site={site.data} />;
  }
  return <OpenHelpCentre site={site.data} previewingWhileOff={!site.data.enabled} />;
}

/** Marks the page customer-facing and colours it with the brand colour (tokens.css does the rest). */
function CustomerFacing({ brandColor, children }: { brandColor: string | null; children: ReactNode }) {
  const style = brandColor ? ({ "--es-accent": brandColor } as CSSProperties) : undefined;
  return (
    <div data-customer-facing="" style={style} className="flex min-h-dvh flex-col bg-paper text-text">
      {children}
    </div>
  );
}

function OpenHelpCentre({ site, previewingWhileOff }: { site: HelpCentreSite; previewingWhileOff: boolean }) {
  const { t } = useTranslation("helpCentre");
  const [contact, setContact] = useState({ open: false, message: "" });

  const context: HelpCentreContext = {
    site,
    openContact: (message) => setContact({ open: true, message }),
  };

  return (
    <CustomerFacing brandColor={site.brandColor}>
      {previewingWhileOff ? (
        <div className="mx-auto w-full max-w-5xl px-6 py-4 max-md:px-4">
          <Callout tone="warn" title={t("site.previewTitle")}>
            {t("site.previewBody")}
          </Callout>
        </div>
      ) : null}
      <header className="bg-brand-500 text-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-6 py-4 max-md:px-4">
          <Link to={helpCentreLink(helpCentrePaths.home)} className="flex min-w-0 items-center gap-3 rounded-control">
            <WorkspaceLogo name={site.workspaceName} />
            <span className="truncate text-[15px] font-semibold">{site.title}</span>
          </Link>
          {site.contactUs ? (
            <Button size="small" icon={<MessageCircle className="size-4" aria-hidden="true" />} onClick={() => context.openContact("")}>
              {t("contact.open")}
            </Button>
          ) : null}
        </div>
      </header>
      <main className="flex-1">
        <Outlet context={context} />
      </main>
      <ContactPanel
        open={contact.open}
        initialMessage={contact.message}
        helpCentreTitle={site.title}
        brandColor={site.brandColor}
        onClose={() => setContact({ open: false, message: "" })}
      />
    </CustomerFacing>
  );
}

/**
 * The workspace's mark: its initials on a white tile in the brand colour.
 * Workspaces don't have a logo upload yet; when they do, the logo goes here.
 */
function WorkspaceLogo({ name }: { name: string }) {
  return (
    <span className="flex size-8 shrink-0 items-center justify-center rounded-control bg-white text-[13px] font-bold text-brand-ink" aria-hidden="true">
      {initials(name)}
    </span>
  );
}

/** What customers see while the help centre is turned off. */
function TurnedOffPage({ site }: { site: HelpCentreSite }) {
  const { t } = useTranslation("helpCentre");
  useDocumentTitle(site.title);
  return (
    <CustomerFacing brandColor={site.brandColor}>
      <meta name="robots" content="noindex" />
      <PageFrame width="narrow">
        <div className="pt-16">
          <h1 className="sr-only">{t("site.offTitle")}</h1>
          <Card>
            <EmptyState icon={<EyeOff className="size-5" />} title={t("site.offTitle")} body={t("site.offBody", { name: site.workspaceName })} />
          </Card>
        </div>
      </PageFrame>
    </CustomerFacing>
  );
}
