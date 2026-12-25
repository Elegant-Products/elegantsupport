import type { ReactNode, Ref } from "react";
import { useTranslation } from "react-i18next";
import { ArrowLeft, BookOpen, House, MessageCircle, type LucideIcon } from "lucide-react";
import { cx } from "../lib/cx";
import { AuthorMark } from "./author-mark";
import { TeamDot } from "./home-parts";
import { UnreadBadge } from "./unread-badge";
import type { HeldChat } from "./use-held-chat";
import { brandName, CompactHeader, HeaderButtons, type WidgetBrand, type WidgetFrame } from "./widget-header";

/**
 * The two layouts. Each takes the same two things, the current screen and the chat, and
 * decides where they go. The chat stays on the page while another screen shows, hidden, so
 * its connection and the customer's draft carry on.
 */

export type WidgetTab = "home" | "messages" | "help";

interface LayoutProps {
  brand: WidgetBrand;
  frame: WidgetFrame;
  chat: HeldChat;
  screen: ReactNode;
  /** The chat, or the form where one would sit beside the tabs; null when there is neither. */
  chatScreen: ReactNode;
  /** For moving the keyboard's focus to what just showed. */
  screenRef: Ref<HTMLDivElement>;
  chatRef: Ref<HTMLDivElement>;
}

/** One header over the current screen, or over the chat. */
export function SimpleLayout({ brand, frame, chat, screen, chatScreen, screenRef, chatRef }: LayoutProps) {
  return (
    <>
      <CompactHeader brand={brand} title={brand.welcome || brandName(brand)} frame={frame} />
      <div ref={screenRef} hidden={chat.shown} className="min-h-0 flex-1 overflow-y-auto">
        {screen}
      </div>
      <div ref={chatRef} hidden={!chat.shown} className="min-h-0 flex-1 overflow-y-auto">
        {chatScreen}
      </div>
    </>
  );
}

interface TabsLayoutProps extends LayoutProps {
  /** The tab on screen; null on a screen opened from one, like an article, which has its own Back. */
  currentTab: WidgetTab | null;
  onTab: (tab: WidgetTab) => void;
  /** Enlarged: the tabs on the left, and what was opened from them, the chat or the form on the right. */
  sideBySide: boolean;
  /** What was opened from the tabs, like an article, over the chat beside them; null when the chat or the form shows there. */
  detail: ReactNode;
  /** From the detail to the chat, or to the form when there is none. */
  onLeaveDetail: () => void;
  teamOnline: boolean;
}

/** Home, Messages and Help along the bottom. The chat takes the whole panel, or the right side of it when enlarged, where an article or a past conversation can cover it. */
export function TabsLayout(props: TabsLayoutProps) {
  const { brand, frame, chat, screen, chatScreen, screenRef, chatRef, currentTab, onTab, sideBySide, detail, onLeaveDetail, teamOnline } = props;
  const showsDetail = detail !== null;
  const isHome = currentTab === "home";
  // A window made narrow while the widget is enlarged has room for the chat only.
  const screenSize = sideBySide ? "w-[340px] shrink-0 border-r border-widget-line max-sm:hidden" : "flex-1";

  return (
    <div className="flex min-h-0 flex-1">
      <div hidden={chat.shown && !sideBySide} className={cx("relative flex min-w-0 flex-col", screenSize)}>
        <div ref={screenRef} className="flex min-h-0 flex-1 flex-col overflow-y-auto">
          {screen}
        </div>
        {/* After the screen, so the keyboard reaches what it shows first. Side by side, the chat's header has the buttons. */}
        {sideBySide ? null : (
          <div className={cx("absolute top-3 right-3 rounded-lg", isHome ? "text-white" : "bg-widget-bg")}>
            <HeaderButtons frame={frame} onBrand={isHome} />
          </div>
        )}
        <TabBar current={currentTab} onTab={onTab} unread={chat.unread} brandColor={brand.brandColor} />
      </div>
      <div hidden={!chat.shown && !sideBySide} className="flex min-w-0 flex-1 flex-col">
        {showsDetail ? (
          <DetailHeader frame={frame} chat={chat} onLeave={onLeaveDetail} />
        ) : (
          <ChatHeader brand={brand} frame={frame} chat={chat} teamOnline={teamOnline} onBack={sideBySide ? null : chat.leave} />
        )}
        {showsDetail ? <div className="min-h-0 flex-1 overflow-y-auto">{detail}</div> : null}
        <div ref={chatRef} hidden={showsDetail} className="min-h-0 flex-1 overflow-y-auto">
          {chatScreen}
        </div>
      </div>
    </div>
  );
}

const TABS: { tab: WidgetTab; icon: LucideIcon }[] = [
  { tab: "home", icon: House },
  { tab: "messages", icon: MessageCircle },
  { tab: "help", icon: BookOpen },
];

interface TabBarProps {
  current: WidgetTab | null;
  onTab: (tab: WidgetTab) => void;
  unread: number;
  brandColor: string;
}

function TabBar({ current, onTab, unread, brandColor }: TabBarProps) {
  const { t } = useTranslation("widget");
  return (
    <nav aria-label={t("tabs.label")} className="flex shrink-0 border-t border-widget-line">
      {TABS.map(({ tab, icon: Icon }) => {
        const isCurrent = tab === current;
        return (
          <button
            key={tab}
            type="button"
            onClick={() => onTab(tab)}
            aria-current={isCurrent ? "page" : undefined}
            style={isCurrent ? { color: brandColor } : undefined}
            className={cx("flex flex-1 flex-col items-center gap-1 py-2.5 text-xs font-semibold hover:bg-widget-sunken", !isCurrent && "text-widget-muted")}
          >
            <span className="relative">
              <Icon className="size-5" aria-hidden="true" />
              {tab === "messages" ? <UnreadBadge count={unread} className="absolute -top-2 left-3" /> : null}
            </span>
            {t(`tabs.${tab}`)}
          </button>
        );
      })}
    </nav>
  );
}

interface DetailHeaderProps {
  frame: WidgetFrame;
  chat: HeldChat;
  onLeave: () => void;
}

/** Over an article or a past conversation beside the tabs: the way to the chat, with its new replies, or to the form. */
function DetailHeader({ frame, chat, onLeave }: DetailHeaderProps) {
  const { t } = useTranslation("widget");
  const Icon = chat.started ? ArrowLeft : MessageCircle;
  return (
    <div className="flex shrink-0 items-center justify-between gap-2.5 border-b border-widget-line py-[11px] pr-3 pl-[18px]">
      <button
        type="button"
        onClick={onLeave}
        className="flex h-[34px] items-center gap-2 rounded-lg px-2 text-[14px] font-semibold text-widget-muted hover:bg-widget-sunken hover:text-widget-text"
      >
        <Icon className="size-[18px]" aria-hidden="true" />
        {chat.started ? t("chat.backTo") : t("home.contactTitle")}
        <UnreadBadge count={chat.unread} />
      </button>
      <HeaderButtons frame={frame} onBrand={false} />
    </div>
  );
}

interface ChatHeaderProps {
  brand: WidgetBrand;
  frame: WidgetFrame;
  chat: HeldChat;
  teamOnline: boolean;
  /** Null beside the tabs, where there is nothing to go back to. */
  onBack: (() => void) | null;
}

/** Over the chat: who answered last, and ending it. Over the form, beside the tabs, its title. */
function ChatHeader({ brand, frame, chat, teamOnline, onBack }: ChatHeaderProps) {
  const { t } = useTranslation("widget");
  const reply = chat.started ? chat.latestReply : null;
  const title = chat.started ? t("chat.yours") : t("home.contactTitle");
  return (
    <div className={cx("flex shrink-0 items-center gap-2.5 border-b border-widget-line py-[11px] pr-3", onBack ? "pl-3" : "pl-[18px]")}>
      {onBack ? (
        <button
          type="button"
          onClick={onBack}
          aria-label={t("back")}
          className="flex size-[34px] shrink-0 items-center justify-center rounded-lg text-widget-muted hover:bg-widget-sunken"
        >
          <ArrowLeft className="size-[18px]" aria-hidden="true" />
        </button>
      ) : null}
      {reply ? <AuthorMark size="medium" name={reply.author} ai={reply.ai} photoUrl={reply.photoUrl} brandColor={brand.brandColor} /> : null}
      <div className="flex min-w-0 flex-1 flex-col leading-[1.35]">
        <p className="truncate text-[14px] font-bold">{reply?.author ?? title}</p>
        <p className="flex items-center gap-1.5 text-[13px] text-widget-muted">
          <TeamDot teamOnline={teamOnline} />
          {teamOnline ? t("chat.online") : t("chat.away")}
        </p>
      </div>
      {chat.end ? (
        <button type="button" onClick={chat.end} className="shrink-0 text-[13px] font-semibold text-widget-muted hover:text-widget-text">
          {t("chat.end")}
        </button>
      ) : null}
      <HeaderButtons frame={frame} onBrand={false} />
    </div>
  );
}
