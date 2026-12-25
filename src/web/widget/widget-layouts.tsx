import type { ReactNode, Ref } from "react";
import { useTranslation } from "react-i18next";
import { BookOpen, House, MessagesSquare, type LucideIcon } from "lucide-react";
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
  /** Null while there is no chat. */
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
  /** Enlarged: the tabs on the left and the chat on the right. */
  sideBySide: boolean;
  teamOnline: boolean;
}

/** Home, Messages and Help along the bottom. The chat takes the whole panel, or the right side of it when enlarged. */
export function TabsLayout(props: TabsLayoutProps) {
  const { brand, frame, chat, screen, chatScreen, screenRef, chatRef, currentTab, onTab, sideBySide, teamOnline } = props;
  const { t } = useTranslation("widget");
  // Side by side, the chat's header has the buttons.
  const screenFrame = sideBySide ? null : frame;
  let title = brandName(brand);
  if (currentTab === "messages" || currentTab === "help") {
    title = t(`tabs.${currentTab}`);
  }
  // A window made narrow while the widget is enlarged has room for the chat only.
  const screenSize = sideBySide ? "w-[340px] shrink-0 border-r border-widget-line max-sm:hidden" : "flex-1";

  return (
    <div className="flex min-h-0 flex-1">
      <div hidden={chat.shown && !sideBySide} className={cx("flex min-w-0 flex-col", screenSize)}>
        {currentTab === "home" ? null : <CompactHeader brand={brand} title={title} frame={screenFrame} />}
        <div ref={screenRef} className="flex min-h-0 flex-1 flex-col overflow-y-auto">
          {screen}
        </div>
        {currentTab !== null || sideBySide ? <TabBar current={currentTab} onTab={onTab} unread={chat.unread} brandColor={brand.brandColor} /> : null}
      </div>
      <div hidden={!chat.shown && !sideBySide} className="flex min-w-0 flex-1 flex-col">
        {sideBySide ? (
          <ChatHeader brand={brand} frame={frame} chat={chat} teamOnline={teamOnline} />
        ) : (
          <CompactHeader brand={brand} title={brandName(brand)} frame={frame} />
        )}
        <div ref={chatRef} className="min-h-0 flex-1 overflow-y-auto">
          {chatScreen}
        </div>
      </div>
    </div>
  );
}

const TABS: { tab: WidgetTab; icon: LucideIcon }[] = [
  { tab: "home", icon: House },
  { tab: "messages", icon: MessagesSquare },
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
            className={cx(
              "flex flex-1 flex-col items-center gap-1 py-2.5 text-xs font-medium hover:bg-widget-sunken",
              isCurrent ? "font-semibold" : "text-widget-muted",
            )}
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

/** Over the chat beside the tabs: who answered last, or the team before anyone has. */
function ChatHeader({ brand, frame, chat, teamOnline }: { brand: WidgetBrand; frame: WidgetFrame; chat: HeldChat; teamOnline: boolean }) {
  const { t } = useTranslation("widget");
  const reply = chat.started ? chat.latestReply : null;
  return (
    <div className="flex shrink-0 items-center gap-2.5 border-b border-widget-line px-4 py-3">
      {reply ? <AuthorMark name={reply.author} ai={reply.ai} brandColor={brand.brandColor} /> : null}
      <div className="flex min-w-0 flex-1 flex-col">
        <p className="truncate text-[14px] font-semibold">{reply?.author ?? t("home.chatTitle")}</p>
        <p className="flex items-start gap-1.5 text-xs text-widget-muted">
          <TeamDot teamOnline={teamOnline} />
          {teamOnline ? t("home.chatOnline") : t("home.chatAway")}
        </p>
      </div>
      <HeaderButtons frame={frame} onBrand={false} />
    </div>
  );
}
