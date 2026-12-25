import { useTranslation } from "react-i18next";
import { ChevronRight, History } from "lucide-react";
import type { HomeActions } from "./home-actions";
import { ContactButton, QuestionForm, SuggestedArticles } from "./home-parts";
import { OpenChatCard } from "./open-chat-card";

interface HomeStepProps {
  actions: HomeActions;
  /** Opens the visitor's past conversations; null in the settings preview, which has no visitor. */
  onHistory: (() => void) | null;
}

/** The simple layout's first screen: the open chat on top, then a question with its articles, the form, and past conversations. */
export function HomeStep({ actions, onHistory }: HomeStepProps) {
  const { t } = useTranslation("widget");
  return (
    <div className="flex flex-col gap-3.5 p-[18px]">
      {actions.chat.started ? <OpenChatCard chat={actions.chat} brandColor={actions.brandColor} selected={false} /> : null}
      <QuestionForm actions={actions} />
      <SuggestedArticles actions={actions} />
      <ContactButton actions={actions} />
      {onHistory ? (
        <button type="button" onClick={onHistory} className="flex items-center gap-3 rounded-lg px-2 py-2.5 text-left text-[14px] hover:bg-widget-sunken">
          <History className="size-[18px] shrink-0 text-widget-muted" aria-hidden="true" />
          <span className="min-w-0 flex-1 truncate">{t("home.historyTitle")}</span>
          <ChevronRight className="size-4 shrink-0 text-widget-muted" aria-hidden="true" />
        </button>
      ) : null}
    </div>
  );
}
