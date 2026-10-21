import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import { Clock } from "lucide-react";
import type { LiveChat, Message, TicketSummary } from "../../../shared/types";
import { Badge } from "../../components/badges";
import { PresenceDot } from "../../components/presence";
import { formatDateTime, relativeTime } from "../../lib/format";
import { cx } from "../../lib/cx";
import { useNow } from "../../lib/use-now";

const MINUTE = 60_000;

/** When the chat started waiting for a person, or null when it isn't waiting. */
export function waitingSince(ticket: TicketSummary): string | null {
  if (ticket.chat && ticket.chat.status === "waiting") {
    return ticket.chat.waitingSince;
  }
  return null;
}

/** "Waiting 3 min", counting up while it's on screen. */
export function WaitingChip({ since }: { since: string }) {
  const { t } = useTranslation("inbox");
  const now = useNow(MINUTE / 2);
  const minutes = Math.max(1, Math.floor((now - new Date(since).getTime()) / MINUTE));
  return (
    <Badge tone="warn">
      <Clock className="size-3" aria-hidden="true" />
      {t("chat.waiting", { count: minutes })}
    </Badge>
  );
}

type Presence = "online" | "left" | "ended";

function presenceOf(chat: LiveChat): Presence {
  if (chat.status === "ended") {
    return "ended";
  }
  if (chat.customerOnline) {
    return "online";
  }
  return "left";
}

/** "Online now", "Left the chat" or "Chat ended", next to the channel badge. */
export function ChatPresence({ chat }: { chat: LiveChat }) {
  const { t } = useTranslation("inbox");
  const presence = presenceOf(chat);
  const online = presence === "online";
  return (
    <span className={cx("inline-flex items-center gap-1.5 px-1 text-xs", online ? "font-medium text-success" : "text-muted")}>
      <PresenceDot online={online} />
      {t(`chat.presence.${presence}`)}
    </span>
  );
}

function eventText(message: Message, t: TFunction): string {
  if (message.event === "joined") {
    return t("chat.events.joined", { name: message.authorName });
  }
  return t("chat.events.ended");
}

/** A small centred line in the thread: "Sara Malik joined the chat · 7 min ago". */
export function ChatEventLine({ message }: { message: Message }) {
  const { t } = useTranslation("inbox");
  return (
    <p className="text-center text-xs text-muted">
      {eventText(message, t)}
      {" · "}
      <time dateTime={message.createdAt} title={formatDateTime(message.createdAt)}>
        {relativeTime(message.createdAt, t)}
      </time>
    </p>
  );
}
