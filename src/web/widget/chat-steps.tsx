import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { ThumbsDown, ThumbsUp } from "lucide-react";
import { isValidEmail } from "../lib/validation";
import { WidgetBackButton, WidgetButton, WidgetInput } from "./widget-ui";

/** The chat's screens around the conversation itself: before it starts, when nobody is online, and after it ends. */

/** Asks for the customer's email before the chat starts, when the settings require it. */
export function DetailsStep({ brandColor, onBack, onStart }: { brandColor: string; onBack: () => void; onStart: () => void }) {
  const { t } = useTranslation("widget");
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!isValidEmail(email)) {
      setError(t("form.errors.email"));
      return;
    }
    onStart();
  }

  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-3 p-4">
      <WidgetBackButton onBack={onBack} />
      <p className="text-[15px] font-semibold">{t("chat.detailsTitle")}</p>
      <p className="text-[13px] text-widget-muted">{t("chat.detailsBody")}</p>
      <WidgetInput label={t("form.email")} type="email" required value={email} onChange={(event) => setEmail(event.target.value)} error={error} />
      <WidgetButton type="submit" brandColor={brandColor}>
        {t("chat.start")}
      </WidgetButton>
    </form>
  );
}

/** Nobody is online: offer the contact form instead. */
export function AwayState({ brandColor, onBack, onLeaveMessage }: { brandColor: string; onBack: () => void; onLeaveMessage: () => void }) {
  const { t } = useTranslation("widget");
  return (
    <div className="flex flex-col gap-3 p-4">
      <WidgetBackButton onBack={onBack} />
      <p className="text-[15px] font-semibold">{t("chat.awayTitle")}</p>
      <p className="text-[13px] text-widget-muted">{t("chat.awayBody")}</p>
      <WidgetButton brandColor={brandColor} onClick={onLeaveMessage} className="self-start">
        {t("chat.leaveMessage")}
      </WidgetButton>
    </div>
  );
}

/** "How was this chat?" after the customer ends it. */
export function RatingStep({ brandColor, onRated }: { brandColor: string; onRated: () => void }) {
  const { t } = useTranslation("widget");
  return (
    <div className="flex flex-col items-center gap-4 px-6 py-12 text-center">
      <p className="text-[15px] font-semibold">{t("chat.rateTitle")}</p>
      <div className="flex gap-3">
        <button
          type="button"
          onClick={onRated}
          aria-label={t("chat.rateGood")}
          className="flex size-12 items-center justify-center rounded-full border border-widget-line hover:bg-widget-sunken"
        >
          <ThumbsUp className="size-5" style={{ color: brandColor }} aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={onRated}
          aria-label={t("chat.rateBad")}
          className="flex size-12 items-center justify-center rounded-full border border-widget-line hover:bg-widget-sunken"
        >
          <ThumbsDown className="size-5 text-widget-muted" aria-hidden="true" />
        </button>
      </div>
      <button type="button" onClick={onRated} className="text-xs text-widget-muted hover:text-widget-text">
        {t("chat.skipRating")}
      </button>
    </div>
  );
}
