import { useTranslation } from "react-i18next";
import { BookOpen, Sparkles } from "lucide-react";
import { failureText } from "./widget-api";
import type { AnswerSource, WidgetAnswer } from "./widget-source";
import { useLoad, type Loading } from "./use-widget-content";
import { WidgetBackButton, WidgetButton, WidgetSpinner } from "./widget-ui";

interface AnswerStepProps {
  question: string;
  /** Asks the AI teammate. */
  answer: (question: string) => Promise<WidgetAnswer>;
  brandColor: string;
  onSolved: () => void;
  onStillNeedHelp: () => void;
  /** Null in the big column, where the question box is still on screen. */
  onBack: (() => void) | null;
}

function isAnswered(result: Loading<WidgetAnswer>): boolean {
  return result.state === "loaded" && result.data.answer !== null;
}

/**
 * The AI teammate's answer, with the articles it used, then "Did that answer your
 * question?". When it doesn't know, or the answer can't load, the contact form is
 * one click away.
 */
export function AnswerStep({ question, answer, brandColor, onSolved, onStillNeedHelp, onBack }: AnswerStepProps) {
  const { t } = useTranslation("widget");
  const { result } = useLoad(() => answer(question));
  const answered = isAnswered(result);
  const offerContactForm = result.state !== "loading" && !answered;

  return (
    <div className="flex flex-col gap-3 p-[18px]">
      {onBack ? <WidgetBackButton onBack={onBack} /> : null}
      <div className="self-end rounded-2xl rounded-br-md bg-widget-sunken px-3 py-2 text-[14px]">{question}</div>
      <div aria-live="polite" className="flex flex-col gap-2 rounded-2xl rounded-bl-md border border-widget-line px-3 py-2.5 text-[14px] leading-relaxed">
        <span className="inline-flex items-center gap-1.5 text-[13px] font-medium" style={{ color: brandColor }}>
          <Sparkles className="size-3.5" aria-hidden="true" />
          {t("answer.from")}
        </span>
        <AnswerBody result={result} brandColor={brandColor} />
      </div>
      {answered ? (
        <>
          <p className="text-[13px] text-widget-muted">{t("answer.helpful")}</p>
          <div className="flex gap-2">
            <WidgetButton brandColor={brandColor} onClick={onSolved}>
              {t("answer.yes")}
            </WidgetButton>
            <WidgetButton brandColor={brandColor} variant="plain" onClick={onStillNeedHelp}>
              {t("answer.no")}
            </WidgetButton>
          </div>
        </>
      ) : null}
      {offerContactForm ? (
        <WidgetButton brandColor={brandColor} className="self-start" onClick={onStillNeedHelp}>
          {t("article.contact")}
        </WidgetButton>
      ) : null}
    </div>
  );
}

function AnswerBody({ result, brandColor }: { result: Loading<WidgetAnswer>; brandColor: string }) {
  const { t } = useTranslation("widget");
  if (result.state === "loading") {
    return (
      <p role="status" className="inline-flex items-center gap-2 text-widget-muted">
        <WidgetSpinner />
        {t("answer.finding")}
      </p>
    );
  }
  if (result.state === "failed") {
    return <p role="alert">{failureText(result.error, t("answer.failed"))}</p>;
  }
  if (result.data.answer === null) {
    return <p>{t("answer.noMatch")}</p>;
  }
  return (
    <>
      <p className="whitespace-pre-line">{result.data.answer}</p>
      {result.data.sources.length > 0 ? (
        <div className="flex flex-col gap-1 border-t border-widget-line pt-2">
          <span className="text-[13px] text-widget-muted">{t("answer.sources")}</span>
          {result.data.sources.map((source) => (
            <Source key={source.id} source={source} brandColor={brandColor} />
          ))}
        </div>
      ) : null}
    </>
  );
}

/** An article the answer is based on: a link to the help centre, or its title in the preview. */
function Source({ source, brandColor }: { source: AnswerSource; brandColor: string }) {
  const icon = <BookOpen className="size-3.5 shrink-0" aria-hidden="true" />;
  if (source.url === null) {
    return (
      <span className="inline-flex items-center gap-1.5 text-[13px]" style={{ color: brandColor }}>
        {icon}
        {source.title}
      </span>
    );
  }
  return (
    <a
      href={source.url}
      target="_blank"
      rel="noreferrer"
      className="inline-flex items-center gap-1.5 text-[13px] hover:underline"
      style={{ color: brandColor }}
    >
      {icon}
      {source.title}
    </a>
  );
}
