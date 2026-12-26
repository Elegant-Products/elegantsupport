import type { TFunction } from "i18next";
import { helpCentrePaths } from "../../shared/help-centre";
import { AlertTriangle, Clock, EyeOff, FileQuestion, Icon } from "./icons";
import { BareDocument, Document, HelpCentrePage } from "./layout";
import { pageLink, type PageContext } from "./page-context";
import { SearchBox } from "./parts";
import { BrandBand, ButtonLink, Card, EmptyState, PageFrame } from "./ui";

/** A collection or article that doesn't exist, isn't public or isn't published, and any other unknown address. */
export function NotFoundPage({ page }: { page: PageContext }) {
  const { t } = page;
  return (
    <HelpCentrePage page={page} meta={{ title: t("notFound.title"), description: t("notFound.body"), path: helpCentrePaths.home, noIndex: true }}>
      <BrandBand>
        <SearchBox page={page} />
      </BrandBand>
      <PageFrame width="narrow">
        <h1 class="sr-only">{t("notFound.title")}</h1>
        <Card>
          <EmptyState
            icon={<Icon icon={FileQuestion} className="size-5" />}
            title={t("notFound.title")}
            body={t("notFound.body")}
            action={<ButtonLink href={pageLink(page, helpCentrePaths.home)}>{t("notFound.action")}</ButtonLink>}
          />
        </Card>
      </PageFrame>
    </HelpCentrePage>
  );
}

/** What customers see while the help centre is turned off. */
export function TurnedOffPage({ page }: { page: PageContext }) {
  const { site, t } = page;
  const body = t("site.offBody", { name: site.workspaceName });
  return (
    <Document page={page} meta={{ title: null, description: body, path: helpCentrePaths.home, noIndex: true }}>
      <main class="flex-1">
        <PageFrame width="narrow">
          <div class="pt-16">
            <h1 class="sr-only">{t("site.offTitle")}</h1>
            <Card>
              <EmptyState icon={<Icon icon={EyeOff} className="size-5" />} title={t("site.offTitle")} body={body} />
            </Card>
          </div>
        </PageFrame>
      </main>
    </Document>
  );
}

/** A preview link opened after its ten minutes, or one for another workspace's help centre. */
export function PreviewExpiredPage({ page }: { page: PageContext }) {
  const { t } = page;
  const title = t("site.previewExpiredTitle");
  const body = t("site.previewExpiredBody");
  return (
    <Document page={page} meta={{ title, description: body, path: helpCentrePaths.home, noIndex: true }}>
      <main class="flex-1">
        <PageFrame width="narrow">
          <div class="pt-16">
            <h1 class="sr-only">{title}</h1>
            <Card>
              <EmptyState icon={<Icon icon={Clock} className="size-5" />} title={title} body={body} />
            </Card>
          </div>
        </PageFrame>
      </main>
    </Document>
  );
}

/**
 * A page that couldn't be built, or an address with no help centre behind it
 * yet. The plain frame, without the workspace's name or colour, which may be
 * what failed to load.
 */
export function MessagePage({ t, title, body, retry }: { t: TFunction; title: string; body: string; retry: boolean }) {
  return (
    <BareDocument title={title}>
      <main class="flex-1">
        <PageFrame width="narrow">
          <div class="pt-16">
            <h1 class="sr-only">{title}</h1>
            <Card>
              <EmptyState
                icon={<Icon icon={AlertTriangle} className="size-5" />}
                title={title}
                body={body}
                action={retry ? <ButtonLink href="">{t("error.action")}</ButtonLink> : undefined}
              />
            </Card>
          </div>
        </PageFrame>
      </main>
    </BareDocument>
  );
}
