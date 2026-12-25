import { useTranslation } from "react-i18next";
import { ChevronRight, MessagesSquare } from "lucide-react";
import { cx } from "../lib/cx";
import { AuthorMark } from "./author-mark";
import { messagePreview } from "./reply-text";
import { UnreadBadge } from "./unread-badge";
import type { HeldChat } from "./use-held-chat";

/** The chat the customer has open: who answered last, the latest message and how many replies are new. Pressing it goes back to the chat. */
export function OpenChatCard({ chat, brandColor, raised = false }: { chat: HeldChat; brandColor: string; raised?: boolean }) {
  const { t } = useTranslation("widget");
  const { latestReply, unread } = chat;
  const spoken = chat.entries.filter((entry) => entry.kind !== "event");
  const latest = spoken[spoken.length - 1];
  const hasUnread = unread > 0;

  return (
    <button
      type="button"
      onClick={chat.show}
      className={cx(
        "flex w-full items-center gap-2.5 rounded-xl border border-widget-line bg-widget-bg px-3 py-3 text-left text-[13px] text-widget-text hover:bg-widget-sunken",
        raised && "shadow-menu",
      )}
    >
      {latestReply ? (
        <AuthorMark name={latestReply.author} ai={latestReply.ai} brandColor={brandColor} />
      ) : (
        <MessagesSquare className="size-5 shrink-0" style={{ color: brandColor }} aria-hidden="true" />
      )}
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate font-semibold">{latestReply?.author ?? t("chat.yours")}</span>
        {latest ? <span className={cx("truncate", hasUnread ? "font-medium" : "text-widget-muted")}>{messagePreview(latest)}</span> : null}
      </span>
      {hasUnread ? <UnreadBadge count={unread} /> : <ChevronRight className="size-4 shrink-0 text-widget-muted" aria-hidden="true" />}
    </button>
  );
}
