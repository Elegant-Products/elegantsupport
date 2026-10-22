import { useTranslation } from "react-i18next";
import type { KbArticle } from "../../shared/types";
import { HelpCentreLink } from "./help-centre-link";
import { helpCentrePaths } from "../../shared/help-centre";
import { useHelpCentreSettings } from "./queries";

/**
 * "View on help centre" for a knowledge base article. Drafts aren't on the
 * help centre, so they get nothing; an article in a category that isn't
 * public says so instead of linking to a page customers can't open.
 */
export function ViewArticleOnHelpCentre({ article }: { article: KbArticle }) {
  const { t } = useTranslation("helpCentre");
  const settings = useHelpCentreSettings();

  if (article.status !== "published") {
    return null;
  }
  const categoryIsPrivate = settings.data !== undefined && !settings.data.publicCategoryIds.includes(article.categoryId);
  if (categoryIsPrivate) {
    return <p className="text-[13px] text-muted">{t("agent.privateCategory")}</p>;
  }
  return <HelpCentreLink path={helpCentrePaths.article(article.slug)} label={t("agent.viewArticle")} size="small" />;
}
