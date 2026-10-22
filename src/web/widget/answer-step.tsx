import { useTranslation } from "react-i18next";
import { BookOpen, Sparkles } from "lucide-react";
import type { KbArticle } from "../../shared/types";
import { stripMarkdown } from "../../shared/markdown";
import { matchArticles } from "./article-matching";
import { WidgetBackButton, WidgetButton } from "./widget-ui";

interface AnswerStepProps {
  question: string;
  articles: KbArticle[];
  brandColor: string;
  onSolved: () => void;
  onStillNeedHelp: () => void;
  onBack: () => void;
}

/** The AI teammate's answer, with the articles it used. In the preview the answer comes from the best-matching article. */
export function AnswerStep({ question, articles, brandColor, onSolved, onStillNeedHelp, onBack }: AnswerStepProps) {
  const { t } = useTranslation("widget");
  const sources = matchArticles(articles, question).slice(0, 2);
  const firstSource = sources[0];

  return (
    <div className="flex flex-col gap-3 p-4">
      <WidgetBackButton onBack={onBack} />
      <div className="self-end rounded-2xl rounded-br-md bg-widget-sunken px-3 py-2 text-[13px]">{question}</div>
      <div className="flex flex-col gap-2 rounded-2xl rounded-bl-md border border-widget-line px-3 py-2.5 text-[13px] leading-relaxed">
        <span className="inline-flex items-center gap-1.5 text-xs font-medium" style={{ color: brandColor }}>
          <Sparkles className="size-3.5" aria-hidden="true" />
          {t("answer.from")}
        </span>
        <p>{firstSource ? summarise(firstSource.body) : t("answer.noMatch")}</p>
        {sources.length > 0 ? (
          <div className="flex flex-col gap-1 border-t border-widget-line pt-2">
            <span className="text-xs text-widget-muted">{t("answer.sources")}</span>
            {sources.map((article) => (
              <span key={article.id} className="inline-flex items-center gap-1.5 text-xs" style={{ color: brandColor }}>
                <BookOpen className="size-3.5" aria-hidden="true" />
                {article.title}
              </span>
            ))}
          </div>
        ) : null}
      </div>
      <p className="text-xs text-widget-muted">{t("answer.helpful")}</p>
      <div className="flex gap-2">
        <WidgetButton brandColor={brandColor} onClick={onSolved}>
          {t("answer.yes")}
        </WidgetButton>
        <WidgetButton brandColor={brandColor} variant="plain" onClick={onStillNeedHelp}>
          {t("answer.no")}
        </WidgetButton>
      </div>
    </div>
  );
}

/** The first two sentences of an article, without Markdown symbols. */
function summarise(body: string): string {
  const plain = stripMarkdown(body).replace(/\s+/g, " ").trim();
  const sentences = plain.match(/[^.!?]+[.!?]/g) ?? [plain];
  return sentences.slice(0, 2).join(" ").trim();
}
