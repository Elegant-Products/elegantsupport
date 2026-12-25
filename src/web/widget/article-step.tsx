import { useTranslation } from "react-i18next";
import type { WidgetArticleSummary } from "../../shared/types";
import { cx } from "../lib/cx";
import { ArticleBody } from "./article-body";
import { failureText } from "./widget-api";
import type { WidgetSource } from "./widget-source";
import { useLoad } from "./use-widget-content";
import { WidgetBackButton, WidgetButton, WidgetFailure } from "./widget-ui";

interface ArticleStepProps {
  /** The suggestion that was clicked: its title shows while the text loads. */
  article: WidgetArticleSummary;
  source: WidgetSource;
  brandColor: string;
  /** Null in the big column, where the list it came from is still on screen. */
  onBack: (() => void) | null;
  onStillNeedHelp: () => void;
}

export function ArticleStep({ article, source, brandColor, onBack, onStillNeedHelp }: ArticleStepProps) {
  const { t } = useTranslation("widget");
  const { result, retry } = useLoad(() => source.getArticle(article.id));

  return (
    <div className={cx("flex flex-col gap-3 pb-[18px]", onBack ? "px-[18px]" : "px-7 pt-6")}>
      {/* Stays in sight in a long article, and keeps the text from running under the window's buttons. */}
      {onBack ? (
        <div className="sticky top-0 -mx-[18px] bg-widget-bg px-[18px] pt-[18px] pb-2">
          <WidgetBackButton onBack={onBack} />
        </div>
      ) : null}
      <h3 className="text-[21px] leading-tight font-semibold text-widget-text">{article.title}</h3>
      {result.state === "loading" ? <ArticleSkeleton /> : null}
      {result.state === "failed" ? <WidgetFailure message={failureText(result.error, t("article.failed"))} brandColor={brandColor} onRetry={retry} /> : null}
      {result.state === "loaded" ? <ArticleBody body={result.data.body} brandColor={brandColor} /> : null}
      <div className="mt-2 flex flex-col gap-2 border-t border-widget-line pt-3">
        <p className="text-[13px] text-widget-muted">{t("article.stillNeedHelp")}</p>
        <WidgetButton brandColor={brandColor} variant="link" className="self-start" onClick={onStillNeedHelp}>
          {t("article.contact")}
        </WidgetButton>
      </div>
    </div>
  );
}

/** Grey lines where the article's text will be. */
function ArticleSkeleton() {
  return (
    <div className="flex flex-col gap-2" aria-hidden="true">
      <span className="h-3 w-full rounded bg-widget-sunken" />
      <span className="h-3 w-11/12 rounded bg-widget-sunken" />
      <span className="h-3 w-4/5 rounded bg-widget-sunken" />
    </div>
  );
}
