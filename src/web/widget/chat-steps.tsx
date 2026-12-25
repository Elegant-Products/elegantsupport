import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { isValidEmail } from "../lib/validation";
import { WidgetBackButton, WidgetButton, WidgetInput } from "./widget-ui";

/** The chat's screens before the conversation itself: before it starts, and when nobody is online. */

interface DetailsStepProps {
  brandColor: string;
  /** Filled in to start with; empty when we don't know it. */
  knownEmail: string;
  onBack: (() => void) | null;
  onStart: (email: string) => void;
}

/** Asks for the customer's email before the chat starts, when the settings require it. */
export function DetailsStep({ brandColor, knownEmail, onBack, onStart }: DetailsStepProps) {
  const { t } = useTranslation("widget");
  const [email, setEmail] = useState(knownEmail);
  const [error, setError] = useState<string | null>(null);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!isValidEmail(email)) {
      setError(t("form.errors.email"));
      return;
    }
    onStart(email.trim());
  }

  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-3 p-[18px]">
      {onBack ? <WidgetBackButton onBack={onBack} /> : null}
      <p className="text-[18px] font-semibold">{t("chat.detailsTitle")}</p>
      <p className="text-[14px] text-widget-muted">{t("chat.detailsBody")}</p>
      <WidgetInput label={t("form.email")} type="email" required value={email} onChange={(event) => setEmail(event.target.value)} error={error} />
      <WidgetButton type="submit" brandColor={brandColor}>
        {t("chat.start")}
      </WidgetButton>
    </form>
  );
}

/** Nobody is online: offer the contact form instead. */
export function AwayState({ brandColor, onBack, onLeaveMessage }: { brandColor: string; onBack: (() => void) | null; onLeaveMessage: () => void }) {
  const { t } = useTranslation("widget");
  return (
    <div className="flex flex-col gap-3 p-[18px]">
      {onBack ? <WidgetBackButton onBack={onBack} /> : null}
      <p className="text-[18px] font-semibold">{t("chat.awayTitle")}</p>
      <p className="text-[14px] text-widget-muted">{t("chat.awayBody")}</p>
      <WidgetButton brandColor={brandColor} onClick={onLeaveMessage} className="self-start">
        {t("chat.leaveMessage")}
      </WidgetButton>
    </div>
  );
}
