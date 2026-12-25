import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import type { SatisfactionScore, WidgetRatingSettings } from "../../shared/types";
import { SATISFACTION_SCORES } from "../../shared/satisfaction";
import { scoreIcons } from "../components/rating-badge";
import { WidgetButton, WidgetTextarea } from "./widget-ui";

interface RatingRequestProps {
  brandColor: string;
  settings: WidgetRatingSettings;
  /** Saves the rating; rejects with what to tell the customer. The preview's resolves straight away. */
  onRate: (score: SatisfactionScore, comment: string) => Promise<void>;
}

/**
 * The satisfaction question on the widget's "Chat ended" screen: Good, Okay
 * or Bad, then a comment when the settings ask for one, then the thank-you.
 */
export function RatingRequest({ brandColor, settings, onRate }: RatingRequestProps) {
  const { t } = useTranslation("widget");
  const [score, setScore] = useState<SatisfactionScore | null>(null);
  const [comment, setComment] = useState("");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function submit(chosen: SatisfactionScore, text: string) {
    setError(null);
    onRate(chosen, text).then(
      () => setSent(true),
      (failure: unknown) => setError(failure instanceof Error ? failure.message : t("chat.failed")),
    );
  }

  function choose(next: SatisfactionScore) {
    setScore(next);
    if (!settings.askForComment) {
      submit(next, "");
    }
  }

  function send(event: FormEvent) {
    event.preventDefault();
    if (score !== null) {
      submit(score, comment);
    }
  }

  if (sent) {
    return (
      <div role="status" className="flex flex-col gap-1">
        <p className="text-[14px] font-semibold">{t("rating.thanksTitle")}</p>
        <p className="text-[14px] text-widget-muted">{t("rating.thanksBody")}</p>
      </div>
    );
  }

  return (
    <div className="flex w-full flex-col items-center gap-3">
      <p className="text-[14px] font-medium">{settings.question}</p>
      <div role="group" aria-label={t("rating.choices")} className="flex gap-2">
        {SATISFACTION_SCORES.map((option) => (
          <ScoreButton key={option} score={option} chosen={score === option} brandColor={brandColor} onChoose={() => choose(option)} />
        ))}
      </div>
      {error ? (
        <p role="alert" className="text-[13px] text-[var(--es-red)]">
          {error}
        </p>
      ) : null}
      {score !== null && settings.askForComment ? (
        <form noValidate onSubmit={send} className="flex w-full flex-col gap-2 text-left">
          <WidgetTextarea label={t("rating.comment")} rows={3} maxLength={500} value={comment} onChange={(event) => setComment(event.target.value)} />
          <WidgetButton type="submit" brandColor={brandColor}>
            {t("rating.send")}
          </WidgetButton>
        </form>
      ) : null}
    </div>
  );
}

interface ScoreButtonProps {
  score: SatisfactionScore;
  chosen: boolean;
  brandColor: string;
  onChoose: () => void;
}

/** One face with its label. The chosen one takes the brand colour. */
function ScoreButton({ score, chosen, brandColor, onChoose }: ScoreButtonProps) {
  const { t } = useTranslation("widget");
  const Icon = scoreIcons[score];
  let chosenStyle = {};
  if (chosen) {
    chosenStyle = { borderColor: brandColor, color: brandColor };
  }
  return (
    <button
      type="button"
      aria-pressed={chosen}
      onClick={onChoose}
      style={chosenStyle}
      className="flex w-20 flex-col items-center gap-1 rounded-lg border border-widget-line py-2 text-[13px] font-medium hover:bg-widget-sunken"
    >
      <Icon className="size-6" aria-hidden="true" />
      {t(`rating.scores.${score}`)}
    </button>
  );
}
