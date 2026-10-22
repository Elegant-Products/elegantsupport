import { useTranslation } from "react-i18next";
import { BookOpen, Sparkles } from "lucide-react";
import { failureText } from "./widget-api";
import type { WidgetAnswer } from "./widget-source";
import { useLoad } from "./use-widget-content";
import { WidgetBackButton, WidgetButton, WidgetSpinner } from "./widget-ui";

interface AnswerStepProps {
  question: string;
  /** Asks the AI teammate. */
  answer: (question: string) => Promise<WidgetAnswer>;
  brandColor: string;
  onSolved: () => void;
  onStillNeedHelp: () => void;
  onBack: () => void;
}

/** The AI teammate's answer, with the articles it used, then "Did that answer your question?". */
export function AnswerStep({ question, answer, brandColor, onSolved, onStillNeedHelp, onBack }: AnswerStepProps) {
  const { t } = useTranslation("widget");
  const { result } = useLoad(() => answer(question));

  return (
    <div className="flex flex-col gap-3 p-4">
      <WidgetBackButton onBack={onBack} />
      <div className="self-end rounded-2xl rounded-br-md bg-widget-sunken px-3 py-2 text-[13px]">{question}</div>
      {result.state === "loading" ? (
        <p role="status" className="inline-flex items-center gap-2 text-[13px] text-widget-muted">
          <WidgetSpinner />
          {t("answer.loading")}
        </p>
      ) : null}
      {result.state === "failed" ? (
        <div role="alert" className="flex flex-col items-start gap-2">
          <p className="text-[13px] text-widget-muted">{failureText(result.error, t("answer.failed"))}</p>
          <WidgetButton brandColor={brandColor} onClick={onStillNeedHelp}>
            {t("article.contact")}
          </WidgetButton>
        </div>
      ) : null}
      {result.state === "loaded" ? <AnswerBubble answer={result.data} brandColor={brandColor} onSolved={onSolved} onStillNeedHelp={onStillNeedHelp} /> : null}
    </div>
  );
}

interface AnswerBubbleProps {
  answer: WidgetAnswer;
  brandColor: string;
  onSolved: () => void;
  onStillNeedHelp: () => void;
}

function AnswerBubble({ answer, brandColor, onSolved, onStillNeedHelp }: AnswerBubbleProps) {
  const { t } = useTranslation("widget");
  return (
    <>
      <div className="flex flex-col gap-2 rounded-2xl rounded-bl-md border border-widget-line px-3 py-2.5 text-[13px] leading-relaxed">
        <span className="inline-flex items-center gap-1.5 text-xs font-medium" style={{ color: brandColor }}>
          <Sparkles className="size-3.5" aria-hidden="true" />
          {t("answer.from")}
        </span>
        <p>{answer.text ?? t("answer.noMatch")}</p>
        {answer.sources.length > 0 ? (
          <div className="flex flex-col gap-1 border-t border-widget-line pt-2">
            <span className="text-xs text-widget-muted">{t("answer.sources")}</span>
            {answer.sources.map((article) => (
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
    </>
  );
}
