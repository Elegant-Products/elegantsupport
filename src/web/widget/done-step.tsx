import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { CheckCircle2 } from "lucide-react";
import { WidgetButton } from "./widget-ui";

interface DoneStepProps {
  brandColor: string;
  title: string;
  /** Left out when the title says it all. */
  body?: string;
  onBack: () => void;
  /** The tick on top. Off when a chat ends, since nothing was sent. */
  showTick?: boolean;
  /** More under the text, like the rating question when a chat ends. */
  children?: ReactNode;
}

/** "We got your message", "Chat ended" and the like: a title, often a line of text, and a way back. */
export function DoneStep({ brandColor, title, body, onBack, showTick = true, children }: DoneStepProps) {
  const { t } = useTranslation("widget");
  return (
    <div className="flex flex-col items-center gap-3 px-6 py-12 text-center">
      {showTick ? <CheckCircle2 className="size-10" style={{ color: brandColor }} aria-hidden="true" /> : null}
      <p className="text-[18px] font-semibold">{title}</p>
      {body ? <p className="text-[14px] text-widget-muted">{body}</p> : null}
      {children}
      <WidgetButton brandColor={brandColor} variant="plain" onClick={onBack}>
        {t("done.back")}
      </WidgetButton>
    </div>
  );
}
