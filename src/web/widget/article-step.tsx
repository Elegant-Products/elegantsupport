import { useTranslation } from "react-i18next";
import type { KbArticle } from "../../shared/types";
import { stripMarkdown } from "../../shared/markdown";
import { WidgetBackButton, WidgetButton } from "./widget-ui";

export function ArticleStep({
  article,
  brandColor,
  onBack,
  onStillNeedHelp,
}: {
  article: KbArticle;
  brandColor: string;
  onBack: () => void;
  onStillNeedHelp: () => void;
}) {
  const { t } = useTranslation("widget");
  return (
    <div className="flex flex-col gap-3 p-4">
      <WidgetBackButton onBack={onBack} />
      <h3 className="text-[15px] font-semibold text-widget-text">{article.title}</h3>
      <PlainMarkdown text={article.body} />
      <div className="mt-2 flex flex-col gap-2 border-t border-widget-line pt-3">
        <p className="text-xs text-widget-muted">{t("article.stillNeedHelp")}</p>
        <WidgetButton brandColor={brandColor} variant="plain" className="self-start px-0" onClick={onStillNeedHelp}>
          {t("article.contact")}
        </WidgetButton>
      </div>
    </div>
  );
}

/** Article text without Markdown symbols, for the small preview panel. */
function PlainMarkdown({ text }: { text: string }) {
  const paragraphs = stripMarkdown(text)
    .split(/\n{2,}/)
    .filter((paragraph) => paragraph.trim() !== "");
  return (
    <div className="flex flex-col gap-2 text-[13px] leading-relaxed text-widget-text">
      {paragraphs.map((paragraph, index) => (
        <p key={index} className="whitespace-pre-line">
          {paragraph}
        </p>
      ))}
    </div>
  );
}
