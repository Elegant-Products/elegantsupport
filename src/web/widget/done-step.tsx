import { useTranslation } from "react-i18next";
import { CheckCircle2 } from "lucide-react";
import { WidgetButton } from "./widget-ui";

/** "We got your message" and similar: a tick, a title, a line of text and a way back. */
export function DoneStep({ brandColor, title, body, onBack }: { brandColor: string; title: string; body: string; onBack: () => void }) {
  const { t } = useTranslation("widget");
  return (
    <div className="flex flex-col items-center gap-3 px-6 py-12 text-center">
      <CheckCircle2 className="size-10" style={{ color: brandColor }} aria-hidden="true" />
      <p className="text-[15px] font-semibold">{title}</p>
      <p className="text-[13px] text-widget-muted">{body}</p>
      <WidgetButton brandColor={brandColor} variant="plain" onClick={onBack}>
        {t("done.back")}
      </WidgetButton>
    </div>
  );
}
