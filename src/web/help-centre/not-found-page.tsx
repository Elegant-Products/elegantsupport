import { useTranslation } from "react-i18next";
import { FileQuestion } from "lucide-react";
import { ButtonLink } from "../components/button";
import { Card, PageFrame } from "../components/layout";
import { EmptyState } from "../components/states";
import { BrandBand } from "./brand-band";
import { PageMeta } from "./page-meta";
import { helpCentreLink, helpCentrePaths } from "./paths";
import { SearchBox } from "./search-box";

/** A collection or article that doesn't exist, isn't public or isn't published, and any other unknown address. */
export function HelpCentreNotFound() {
  const { t } = useTranslation("helpCentre");
  return (
    <>
      <PageMeta title={t("notFound.title")} description={t("notFound.body")} path={helpCentrePaths.home} noIndex />
      <BrandBand>
        <SearchBox />
      </BrandBand>
      <PageFrame width="narrow">
        <h1 className="sr-only">{t("notFound.title")}</h1>
        <Card>
          <EmptyState
            icon={<FileQuestion className="size-5" />}
            title={t("notFound.title")}
            body={t("notFound.body")}
            action={<ButtonLink to={helpCentreLink(helpCentrePaths.home)}>{t("notFound.action")}</ButtonLink>}
          />
        </Card>
      </PageFrame>
    </>
  );
}
