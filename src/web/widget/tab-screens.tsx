import { useTranslation } from "react-i18next";
import { Mail, MessagesSquare, type LucideIcon } from "lucide-react";
import { WorkspaceLogo } from "../components/workspace-logo";
import type { Id } from "../../shared/types";
import { AwayNotice } from "./away-notice";
import { HistoryStep } from "./history-step";
import type { HomeActions } from "./home-actions";
import { ContactButtons, QuestionForm, SuggestedArticles, TeamDot } from "./home-parts";
import { OpenChatCard } from "./open-chat-card";
import { HeaderButtons, type WidgetBrand, type WidgetFrame } from "./widget-header";
import type { LiveWidget } from "./widget-source";

/** The tabs layout's three tabs. */

/** Home: a tall header with the welcome, a card over its edge that goes to the chat, and the most read articles. */
export function HomeTab({ actions, brand, frame }: { actions: HomeActions; brand: WidgetBrand; frame: WidgetFrame | null }) {
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="shrink-0 px-4 pt-4 pb-14 text-white" style={{ backgroundColor: brand.brandColor }}>
        <div className="flex items-start justify-between gap-3">
          <WorkspaceLogo name={brand.workspaceName} logoUrl={brand.logoUrl} brandColor={brand.brandColor} />
          {frame ? <HeaderButtons frame={frame} onBrand /> : null}
        </div>
        <p className="pt-4 text-xl leading-snug font-semibold">{brand.welcome || brand.helpCentreName || brand.workspaceName}</p>
        {brand.awayUntil ? <AwayNotice opensAt={brand.awayUntil} /> : null}
      </div>
      <div className="relative -mt-9 shrink-0 px-4">
        <MainCard actions={actions} />
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4">
        <SuggestedArticles actions={actions} />
        {actions.liveChat ? <EmailLink actions={actions} /> : null}
      </div>
    </div>
  );
}

/** The one thing to do first: back to the open chat, a new one, or a message where there is no live chat. */
function MainCard({ actions }: { actions: HomeActions }) {
  const { t } = useTranslation("widget");
  if (actions.chat.started) {
    return <OpenChatCard chat={actions.chat} brandColor={actions.brandColor} raised />;
  }
  if (!actions.liveChat) {
    return <StartCard icon={Mail} brandColor={actions.brandColor} title={t("home.contactTitle")} body={t("home.contactBody")} onStart={actions.onContact} />;
  }
  const { teamOnline } = actions;
  const body = teamOnline ? t("home.chatOnline") : t("home.chatAway");
  return (
    <StartCard
      icon={MessagesSquare}
      brandColor={actions.brandColor}
      title={t("home.chatTitle")}
      body={body}
      teamOnline={teamOnline}
      onStart={actions.chat.show}
    />
  );
}

interface StartCardProps {
  icon: LucideIcon;
  brandColor: string;
  title: string;
  body: string;
  /** Shows the green or grey dot; left out where nobody needs to be online. */
  teamOnline?: boolean;
  onStart: () => void;
}

function StartCard({ icon: Icon, brandColor, title, body, teamOnline, onStart }: StartCardProps) {
  return (
    <button
      type="button"
      onClick={onStart}
      className="flex w-full items-center justify-between gap-3 rounded-xl border border-widget-line bg-widget-bg px-4 py-3 text-left text-[13px] text-widget-text shadow-menu hover:bg-widget-sunken"
    >
      <span className="flex flex-col gap-0.5">
        <span className="font-semibold">{title}</span>
        <span className="flex items-start gap-1.5 text-xs text-widget-muted">
          {teamOnline !== undefined ? <TeamDot teamOnline={teamOnline} /> : null}
          {body}
        </span>
      </span>
      <Icon className="size-5 shrink-0" style={{ color: brandColor }} aria-hidden="true" />
    </button>
  );
}

function EmailLink({ actions }: { actions: HomeActions }) {
  const { t } = useTranslation("widget");
  return (
    <button type="button" onClick={actions.onContact} className="flex items-center gap-2.5 rounded-lg px-1.5 py-2 text-left text-[13px] hover:bg-widget-sunken">
      <Mail className="size-4 shrink-0 text-widget-muted" aria-hidden="true" />
      <span className="flex flex-col">
        <span>{t("home.contactTitle")}</span>
        <span className="text-xs text-widget-muted">{t("home.contactBody")}</span>
      </span>
    </button>
  );
}

interface MessagesTabProps {
  actions: HomeActions;
  /** The visitor's conversations; null in the settings preview, which has no visitor. */
  history: LiveWidget | null;
  onOpenConversation: (conversationId: Id) => void;
}

/** Messages: the open chat, the visitor's other conversations, and starting a new one. */
export function MessagesTab({ actions, history, onOpenConversation }: MessagesTabProps) {
  const { t } = useTranslation("widget");
  const { chat, brandColor } = actions;
  const showsNone = history === null && !chat.started;
  return (
    <div className="flex flex-col gap-3 p-4">
      {chat.started ? <OpenChatCard chat={chat} brandColor={brandColor} /> : null}
      {history ? <HistoryStep live={history} brandColor={brandColor} openChat={chat} onBack={null} onOpen={onOpenConversation} /> : null}
      {showsNone ? <p className="text-[13px] text-widget-muted">{t("history.empty")}</p> : null}
      <ContactButtons actions={actions} />
    </div>
  );
}

/** Help: ask a question and read articles. */
export function HelpTab({ actions }: { actions: HomeActions }) {
  return (
    <div className="flex flex-col gap-4 p-4">
      <QuestionForm actions={actions} />
      <SuggestedArticles actions={actions} />
    </div>
  );
}
