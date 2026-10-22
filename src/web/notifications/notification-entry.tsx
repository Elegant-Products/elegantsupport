import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { Bell, ChevronDown } from "lucide-react";
import type { Notification, NotificationKind } from "../../shared/types";
import { Button } from "../components/button";
import { Spinner } from "../components/states";
import { getNotificationKind } from "../extensions";
import { cx } from "../lib/cx";
import { relativeTime } from "../lib/format";
import type { NotificationGroup } from "./group-notifications";

interface NotificationEntryProps {
  group: NotificationGroup;
  /** The ticket is being looked up before it opens. */
  opening: boolean;
  onOpen: () => void;
}

/**
 * One ticket's notifications: the newest one's title, body and date, and a
 * "N updates" button that shows the older ones in place. Unread entries
 * have a tinted background, a bold title and a dot.
 */
export function NotificationEntry({ group, opening, onOpen }: NotificationEntryProps) {
  const { t } = useTranslation("notifications");
  const [expanded, setExpanded] = useState(false);
  const olderListId = useId();
  const unread = group.unreadIds.length > 0;
  const newest = group.newest;

  return (
    <div className={cx("flex flex-col", unread && "bg-brand-50")}>
      <button
        type="button"
        onClick={onOpen}
        disabled={opening}
        aria-busy={opening || undefined}
        className="flex w-full items-start gap-3 px-4 py-3 text-left transition-colors hover:bg-sunken disabled:cursor-wait"
      >
        <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full bg-sunken text-muted">
          {opening ? <Spinner size={14} /> : <KindIcon kind={newest.kind} className="size-3.5" />}
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="flex items-baseline gap-2">
            <span className={cx("line-clamp-2 min-w-0 flex-1 text-[13px] break-words", unread ? "font-semibold text-ink" : "font-medium text-text")}>
              {newest.title}
            </span>
            <span className="shrink-0 text-xs text-muted">{relativeTime(newest.createdAt, t)}</span>
          </span>
          <span className="line-clamp-2 text-[13px] text-muted">{newest.body}</span>
        </span>
        {unread ? <span role="img" aria-label={t("unread")} className="mt-2 size-2 shrink-0 rounded-full bg-brand-500" /> : null}
      </button>

      {group.older.length > 0 ? (
        <div className="flex flex-col pb-2 pl-14">
          <div>
            <Button
              variant="pill"
              icon={<ChevronDown className={cx("size-3.5 transition-transform", expanded && "rotate-180")} aria-hidden="true" />}
              aria-expanded={expanded}
              aria-controls={olderListId}
              onClick={() => setExpanded((value) => !value)}
            >
              {t("updates", { count: group.older.length })}
            </Button>
          </div>
          {expanded ? (
            <ul id={olderListId} className="flex flex-col gap-2 pt-1 pr-4">
              {group.older.map((notification) => (
                <OlderNotification key={notification.id} notification={notification} />
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

/** An older notification in an expanded group: smaller, one line of body. */
function OlderNotification({ notification }: { notification: Notification }) {
  const { t } = useTranslation("notifications");
  return (
    <li className="flex items-start gap-2 border-l-2 border-line pl-3">
      <KindIcon kind={notification.kind} className="mt-0.5 size-3.5 shrink-0 text-muted" />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="flex items-baseline gap-2">
          <span className={cx("line-clamp-2 min-w-0 flex-1 text-xs break-words", notification.read ? "text-text" : "font-semibold text-ink")}>
            {notification.title}
          </span>
          <span className="shrink-0 text-xs text-muted">{relativeTime(notification.createdAt, t)}</span>
        </span>
        <span className="truncate text-xs text-muted">{notification.body}</span>
      </span>
    </li>
  );
}

/** The icon the notification's kind registered (see registerNotificationKind), or a bell. */
function KindIcon({ kind, className }: { kind: NotificationKind; className: string }) {
  const display = getNotificationKind(kind);
  const Icon = display ? display.icon : Bell;
  return <Icon className={className} aria-hidden="true" />;
}
