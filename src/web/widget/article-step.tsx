import { useTranslation } from "react-i18next";
import type { WidgetArticleSummary } from "../../shared/types";
import { stripMarkdown } from "../../shared/markdown";
import { failureText } from "./widget-api";
import type { WidgetSource } from "./widget-source";
import { useLoad } from "./use-widget-content";
import { WidgetBackButton, WidgetButton, WidgetFailure } from "./widget-ui";

interface ArticleStepProps {
  /** The suggestion that was clicked: its title shows while the text loads. */
  article: WidgetArticleSummary;
  source: WidgetSource;
  brandColor: string;
  onBack: () => void;
  onStillNeedHelp: () => void;
}

export function ArticleStep({ article, source, brandColor, onBack, onStillNeedHelp }: ArticleStepProps) {
  const { t } = useTranslation("widget");
  const { result, retry } = useLoad(() => source.getArticle(article.id));

  return (
    <div className="flex flex-col gap-3 p-[18px]">
      <WidgetBackButton onBack={onBack} />
      <h3 className="text-[18px] font-semibold text-widget-text">{article.title}</h3>
      {result.state === "loading" ? <ArticleSkeleton /> : null}
      {result.state === "failed" ? <WidgetFailure message={failureText(result.error, t("article.failed"))} brandColor={brandColor} onRetry={retry} /> : null}
      {result.state === "loaded" ? <PlainMarkdown text={result.data.body} /> : null}
      <div className="mt-2 flex flex-col gap-2 border-t border-widget-line pt-3">
        <p className="text-[13px] text-widget-muted">{t("article.stillNeedHelp")}</p>
        <WidgetButton brandColor={brandColor} variant="plain" className="self-start px-0" onClick={onStillNeedHelp}>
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

/** Article text without Markdown symbols, for the small panel. */
function PlainMarkdown({ text }: { text: string }) {
  const paragraphs = stripMarkdown(text)
    .split(/\n{2,}/)
    .filter((paragraph) => paragraph.trim() !== "");
  return (
    <div className="flex flex-col gap-2 text-[14px] leading-relaxed text-widget-text">
      {paragraphs.map((paragraph, index) => (
        <p key={index} className="whitespace-pre-line">
          {paragraph}
        </p>
      ))}
    </div>
  );
}
