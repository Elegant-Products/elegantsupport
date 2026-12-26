import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { Clock } from "lucide-react";
import { readLicenceEvent } from "../../../shared/licence-events";
import type { LiveChat, Message } from "../../../shared/types";
import { Badge } from "../../components/badges";
import { PresenceDot } from "../../components/presence";
import { formatDate, formatDateTime, relativeTime } from "../../lib/format";
import { cx } from "../../lib/cx";
import { useNow } from "../../lib/use-now";
import { inboxPath } from "./links";

const MINUTE = 60_000;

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
    <span className={cx("inline-flex shrink-0 items-center gap-1.5 px-1 text-xs whitespace-nowrap", online ? "font-medium text-success" : "text-muted")}>
      <PresenceDot online={online} />
      {t(`chat.presence.${presence}`)}
    </span>
  );
}

function licenceExtendedText(message: Message, t: TFunction): string {
  const { licence, keyEnding, oldExpiry, newExpiry } = readLicenceEvent(message.eventDetail);
  return t("events.licenceExtended", {
    name: message.authorName,
    licence,
    keyEnding,
    oldExpiry: formatDate(oldExpiry ?? ""),
    newExpiry: formatDate(newExpiry ?? ""),
  });
}

function eventText(message: Message, t: TFunction): string {
  const number = message.eventTicket?.number;
  switch (message.event) {
    case "joined":
      return t("events.joined", { name: message.authorName });
    case "reopened":
      return t("events.reopened", { name: message.authorName });
    case "mergedInto":
      return t("events.mergedInto", { number });
    case "mergedFrom":
      return t("events.mergedFrom", { number });
    case "snoozeEnded":
      return t("events.snoozeEnded");
    case "assignedByRule":
      return t("events.assignedByRule", { rule: message.authorName, name: message.eventDetail });
    case "autoClosed":
      return t("events.autoClosed", { count: Number(message.eventDetail) });
    case "licenceKeyCopied":
    case "licenceSiteRemoved":
    case "licenceKeyReplaced":
      return t(`events.${message.event}`, { name: message.authorName, ...readLicenceEvent(message.eventDetail) });
    case "licenceExtended":
      return licenceExtendedText(message, t);
    default:
      return t("events.ended");
  }
}

/** The event's words; a merge line links to the other ticket. */
function EventText({ message }: { message: Message }) {
  const { t } = useTranslation("inbox");
  const text = eventText(message, t);
  const otherTicket = message.eventTicket;
  if (!otherTicket) {
    return <>{text}</>;
  }
  return (
    <Link to={inboxPath({ view: "all" }, otherTicket.id)} className="font-medium text-brand-ink hover:underline">
      {text}
    </Link>
  );
}

/** A small centred line in the thread: "Sara Malik joined the chat · 7 min ago", "Merged into #1040 · just now". */
export function ConversationEventLine({ message }: { message: Message }) {
  const { t } = useTranslation("inbox");
  return (
    <p className="text-center text-xs text-muted">
      <EventText message={message} />
      {" · "}
      <time dateTime={message.createdAt} title={formatDateTime(message.createdAt)}>
        {relativeTime(message.createdAt, t)}
      </time>
    </p>
  );
}
