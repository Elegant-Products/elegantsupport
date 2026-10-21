import { useTranslation } from "react-i18next";
import { CheckCircle2 } from "lucide-react";
import { WidgetButton } from "./widget-ui";

interface DoneStepProps {
  brandColor: string;
  title: string;
  body: string;
  onBack: () => void;
  /** The tick on top. Off when a chat ends, since nothing was sent. */
  showTick?: boolean;
}

/** "We got your message", "Chat ended" and the like: a title, a line of text and a way back. */
export function DoneStep({ brandColor, title, body, onBack, showTick = true }: DoneStepProps) {
  const { t } = useTranslation("widget");
  return (
    <div className="flex flex-col items-center gap-3 px-6 py-12 text-center">
      {showTick ? <CheckCircle2 className="size-10" style={{ color: brandColor }} aria-hidden="true" /> : null}
      <p className="text-[15px] font-semibold">{title}</p>
      <p className="text-[13px] text-widget-muted">{body}</p>
      <WidgetButton brandColor={brandColor} variant="plain" onClick={onBack}>
        {t("done.back")}
      </WidgetButton>
    </div>
  );
}
