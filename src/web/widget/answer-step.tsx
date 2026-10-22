import { useTranslation } from "react-i18next";
import { BookOpen, Sparkles } from "lucide-react";
import type { KbArticle } from "../../shared/types";
import { simulateAnswer, useLiveAnswer, type AnswerSource, type AnswerState } from "./use-answer";
import { WidgetBackButton, WidgetButton } from "./widget-ui";

interface AnswerStepProps {
  question: string;
  articles: KbArticle[];
  brandColor: string;
  /** Ask the Worker's AI answer endpoint with this embed key, instead of simulating the answer. */
  live?: { embedKey: string };
  onSolved: () => void;
  onStillNeedHelp: () => void;
  onBack: () => void;
}

/** The AI teammate's answer, with the articles it used. In the preview the answer comes from the best-matching article. */
export function AnswerStep(props: AnswerStepProps) {
  if (props.live) {
    return <LiveAnswer {...props} embedKey={props.live.embedKey} />;
  }
  return <AnswerView {...props} state={simulateAnswer(props.articles, props.question)} />;
}

function LiveAnswer(props: AnswerStepProps & { embedKey: string }) {
  const state = useLiveAnswer(props.embedKey, props.question);
  return <AnswerView {...props} state={state} />;
}

function AnswerView({ question, brandColor, state, onSolved, onStillNeedHelp, onBack }: AnswerStepProps & { state: AnswerState }) {
  const { t } = useTranslation("widget");
  const answered = state.status === "done" && state.answer !== null;

  return (
    <div className="flex flex-col gap-3 p-4">
      <WidgetBackButton onBack={onBack} />
      <div className="self-end rounded-2xl rounded-br-md bg-widget-sunken px-3 py-2 text-[13px]">{question}</div>
      <div aria-live="polite" className="flex flex-col gap-2 rounded-2xl rounded-bl-md border border-widget-line px-3 py-2.5 text-[13px] leading-relaxed">
        <span className="inline-flex items-center gap-1.5 text-xs font-medium" style={{ color: brandColor }}>
          <Sparkles className="size-3.5" aria-hidden="true" />
          {t("answer.from")}
        </span>
        <AnswerBody state={state} brandColor={brandColor} />
      </div>
      {answered ? (
        <>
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
      ) : null}
      {state.status === "loading" || answered ? null : (
        <WidgetButton brandColor={brandColor} className="self-start" onClick={onStillNeedHelp}>
          {t("article.contact")}
        </WidgetButton>
      )}
    </div>
  );
}

function AnswerBody({ state, brandColor }: { state: AnswerState; brandColor: string }) {
  const { t } = useTranslation("widget");
  if (state.status === "loading") {
    return <p className="animate-pulse text-widget-muted">{t("answer.finding")}</p>;
  }
  if (state.status === "failed") {
    return <p>{state.message}</p>;
  }
  if (state.answer === null) {
    return <p>{t("answer.noMatch")}</p>;
  }
  return (
    <>
      <p className="whitespace-pre-line">{state.answer}</p>
      {state.sources.length > 0 ? (
        <div className="flex flex-col gap-1 border-t border-widget-line pt-2">
          <span className="text-xs text-widget-muted">{t("answer.sources")}</span>
          {state.sources.map((source) => (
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
      <span className="inline-flex items-center gap-1.5 text-xs" style={{ color: brandColor }}>
        {icon}
        {source.title}
      </span>
    );
  }
  return (
    <a href={source.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-xs hover:underline" style={{ color: brandColor }}>
      {icon}
      {source.title}
    </a>
  );
}
