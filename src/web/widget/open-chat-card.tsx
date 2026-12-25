import { useTranslation } from "react-i18next";
import { ChevronRight, MessageCircle } from "lucide-react";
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
        "flex w-full items-center gap-3 rounded-xl border bg-widget-bg text-left text-[14px] text-widget-text hover:bg-widget-sunken",
        raised ? "border-transparent p-4 shadow-[0_4px_16px_rgb(20_28_60/0.14)]" : "border-widget-line p-3",
      )}
    >
      {latestReply ? (
        <AuthorMark size="large" name={latestReply.author} ai={latestReply.ai} photoUrl={latestReply.photoUrl} brandColor={brandColor} />
      ) : (
        <MessageCircle className="size-5 shrink-0" style={{ color: brandColor }} aria-hidden="true" />
      )}
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate font-semibold">{latestReply?.author ?? t("chat.yours")}</span>
        {latest ? <span className={cx("truncate", hasUnread ? "font-semibold" : "text-widget-muted")}>{messagePreview(latest)}</span> : null}
      </span>
      {hasUnread ? <UnreadBadge count={unread} /> : <ChevronRight className="size-4 shrink-0 text-widget-muted" aria-hidden="true" />}
    </button>
  );
}
