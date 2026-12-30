import { useTranslation } from "react-i18next";
import { MessageCircle } from "lucide-react";
import { WorkspaceLogo } from "../components/workspace-logo";
import type { Id } from "../../shared/types";
import { AuthorMark } from "./author-mark";
import { AwayNotice } from "./away-notice";
import { HistoryStep } from "./history-step";
import type { HomeActions } from "./home-actions";
import { ContactButton, SuggestedArticles, TabTitle } from "./home-parts";
import { OpenChatCard } from "./open-chat-card";
import { brandName, type WidgetBrand } from "./widget-header";
import type { LiveWidget } from "./widget-source";

/** The tabs layout's Home and Messages tabs. Help has its own file (help-tab.tsx). */

/** Home: a tall header with the welcome, a card over its edge that goes to the form or the open chat, and the most read articles. */
export function HomeTab({ actions, brand }: { actions: HomeActions; brand: WidgetBrand }) {
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="shrink-0 px-5 pt-7 pb-[52px] text-white" style={{ backgroundColor: brand.brandColor }}>
        <GreetingMark actions={actions} brand={brand} />
        <p className="pt-3.5 text-2xl leading-[1.3] font-bold">{brand.welcome || brandName(brand)}</p>
        <HomeStatus actions={actions} brand={brand} />
      </div>
      <div className="relative -mt-4 shrink-0 px-[18px]">
        <MainCard actions={actions} />
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-[18px] pt-3.5 pb-[18px]">
        <SuggestedArticles actions={actions} />
      </div>
    </div>
  );
}

/** The teammate the customer is talking to, once they have replied and if they have a photo; otherwise the workspace's logo. */
function GreetingMark({ actions, brand }: { actions: HomeActions; brand: WidgetBrand }) {
  const reply = actions.chat.started ? actions.chat.latestReply : null;
  if (reply?.photoUrl) {
    return <AuthorMark size="huge" name={reply.author} ai={reply.ai} photoUrl={reply.photoUrl} brandColor={brand.brandColor} />;
  }
  return <WorkspaceLogo size="large" name={brand.workspaceName} logoUrl={brand.logoUrl} brandColor={brand.brandColor} />;
}

/** Under the welcome: when the team is back, or how soon to expect a reply. */
function HomeStatus({ actions, brand }: { actions: HomeActions; brand: WidgetBrand }) {
  const { t } = useTranslation("widget");
  if (brand.awayUntil) {
    return <AwayNotice opensAt={brand.awayUntil} />;
  }
  if (!actions.liveChat) {
    return null;
  }
  return <p className="mt-1">{actions.teamOnline ? t("home.online") : t("home.away")}</p>;
}

/** The one thing to do first: back to the open chat, or write to the team. */
function MainCard({ actions }: { actions: HomeActions }) {
  const { t } = useTranslation("widget");
  if (actions.chat.started) {
    return <OpenChatCard chat={actions.chat} brandColor={actions.brandColor} selected={actions.openItem?.kind === "chat"} raised />;
  }
  return (
    <button
      type="button"
      onClick={actions.onContact}
      className="flex w-full items-center justify-between gap-3 rounded-xl bg-widget-bg p-4 text-left text-[14px] text-widget-text shadow-[0_4px_16px_rgb(20_28_60/0.14)] hover:bg-widget-sunken"
    >
      <span className="flex flex-col gap-0.5">
        <span className="font-semibold">{t("home.contactTitle")}</span>
        {actions.liveChat ? null : <span className="text-[13px] text-widget-muted">{t("home.contactBody")}</span>}
      </span>
      <MessageCircle className="size-5 shrink-0" style={{ color: actions.brandColor }} aria-hidden="true" />
    </button>
  );
}

interface MessagesTabProps {
  actions: HomeActions;
  /** The visitor's conversations; null in the settings preview, which has no visitor. */
  history: LiveWidget | null;
  /** Goes up when a conversation changed, so the list loads again. */
  listVersion: number;
  onOpenConversation: (conversationId: Id) => void;
}

/** Messages: the open chat, the visitor's other conversations, and starting a new one. */
export function MessagesTab({ actions, history, listVersion, onOpenConversation }: MessagesTabProps) {
  const { t } = useTranslation("widget");
  const { chat, brandColor, openItem } = actions;
  const showsNone = history === null && !chat.started;
  return (
    <div className="flex flex-col gap-3.5 p-[18px]">
      <TabTitle title={t("tabs.messages")} />
      {chat.started ? (
        <>
          <OpenChatCard chat={chat} brandColor={brandColor} selected={openItem?.kind === "chat"} />
          <ContactButton actions={actions} />
        </>
      ) : null}
      {history ? (
        <HistoryStep
          live={history}
          brandColor={brandColor}
          openChat={chat}
          openItem={openItem}
          listVersion={listVersion}
          onBack={null}
          onOpen={onOpenConversation}
        />
      ) : null}
      {showsNone ? <p className="text-[14px] text-widget-muted">{t("history.empty")}</p> : null}
      {chat.started ? null : <ContactButton actions={actions} />}
    </div>
  );
}
