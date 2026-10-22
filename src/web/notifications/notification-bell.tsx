import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Bell } from "lucide-react";
import { useNotifications } from "../api/queries";
import { IconButton } from "../components/button";
import { Popover } from "../components/popover";
import { countUnreadGroups, groupNotifications } from "./group-notifications";
import { NotificationPanel } from "./notification-panel";

/** Wide enough for a title, two lines of body and the date. */
const PANEL_WIDTH = 380;
/** The badge never shows more than this; above it, it says "9+". */
const BADGE_MAX = 9;

function badgeText(count: number): string {
  if (count > BADGE_MAX) {
    return `${BADGE_MAX}+`;
  }
  return String(count);
}

/** The top bar's bell: how many tickets have unread notifications, and the panel that lists them. */
export function NotificationBell() {
  const { t } = useTranslation("notifications");
  const [open, setOpen] = useState(false);
  const bellRef = useRef<HTMLButtonElement>(null);
  const notifications = useNotifications();
  const unreadCount = countUnreadGroups(groupNotifications(notifications.data ?? []));

  function close() {
    setOpen(false);
  }

  // Escape closes the panel and puts focus back on the bell.
  useEffect(() => {
    if (!open) {
      return;
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
        bellRef.current?.focus();
      }
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open]);

  let label = t("bell");
  if (unreadCount > 0) {
    label = t("bellUnread", { count: unreadCount });
  }

  return (
    <>
      <IconButton ref={bellRef} label={label} size="small" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen((value) => !value)}>
        <Bell className="size-4" aria-hidden="true" />
        {unreadCount > 0 ? (
          <span
            aria-hidden="true"
            className="absolute -top-1 -right-1 flex h-[18px] min-w-[18px] items-center justify-center rounded-full border-2 border-surface bg-brand-500 px-1 text-[10px] leading-none font-semibold text-white tabular-nums"
          >
            {badgeText(unreadCount)}
          </span>
        ) : null}
      </IconButton>
      {/* Says the new count out loud when a notification arrives. */}
      <span role="status" className="sr-only">
        {unreadCount > 0 ? label : ""}
      </span>
      <Popover anchorRef={bellRef} open={open} onDismiss={close} width={PANEL_WIDTH}>
        <NotificationPanel onClose={close} />
      </Popover>
    </>
  );
}
