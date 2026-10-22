import { useId } from "react";
import { useNavigate } from "react-router";
import { useTranslation } from "react-i18next";
import { BellOff } from "lucide-react";
import { useLookUpTicket, useMarkAllNotificationsRead, useMarkNotificationsRead, useNotifications } from "../api/queries";
import { Button } from "../components/button";
import { EmptyState, InlineMessage, SectionError, SkeletonRows } from "../components/states";
import { ticketPath } from "../screens/inbox/links";
import { countUnreadGroups, groupNotifications, type NotificationGroup } from "./group-notifications";
import { NotificationEntry } from "./notification-entry";

/** The bell's panel: notifications grouped by ticket, newest first, with Mark all as read. */
export function NotificationPanel({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation("notifications");
  const titleId = useId();
  const navigate = useNavigate();
  const notifications = useNotifications();
  const markRead = useMarkNotificationsRead();
  const markAllRead = useMarkAllNotificationsRead();
  const lookUpTicket = useLookUpTicket();

  const groups = groupNotifications(notifications.data ?? []);
  const hasUnread = countUnreadGroups(groups) > 0;

  function isOpening(group: NotificationGroup): boolean {
    return lookUpTicket.isPending && lookUpTicket.variables === group.ticketId;
  }

  /** Marks the group read and opens its ticket in the view it belongs to. */
  function open(group: NotificationGroup) {
    if (group.unreadIds.length > 0) {
      markRead.mutate(group.unreadIds);
    }
    lookUpTicket.mutate(group.ticketId, {
      onSuccess: (ticket) => {
        onClose();
        navigate(ticketPath(ticket.id, ticket.status));
      },
    });
  }

  return (
    <div role="dialog" aria-labelledby={titleId} className="flex flex-col">
      <div className="flex items-center justify-between gap-3 border-b border-line py-2 pr-2 pl-4">
        <h2 id={titleId} className="text-sm font-semibold">
          {t("title")}
        </h2>
        <Button variant="ghost" size="small" disabled={!hasUnread} loading={markAllRead.isPending} onClick={() => markAllRead.mutate()}>
          {t("markAllRead")}
        </Button>
      </div>

      {markAllRead.isError ? (
        <div className="border-b border-line px-4 py-2">
          <InlineMessage tone="error">{t("markAllReadFailed")}</InlineMessage>
        </div>
      ) : null}
      {lookUpTicket.isError ? (
        <div className="border-b border-line px-4 py-2">
          <InlineMessage tone="error">{t("openFailed")}</InlineMessage>
        </div>
      ) : null}

      <div className="max-h-[min(28rem,70vh)] overflow-y-auto">
        {notifications.isPending ? <SkeletonRows rows={4} /> : null}
        {notifications.isError ? (
          <SectionError what={t("title")} onRetry={() => void notifications.refetch()} retrying={notifications.isFetching} className="m-3" />
        ) : null}
        {notifications.data && groups.length === 0 ? (
          <EmptyState icon={<BellOff className="size-5" />} title={t("empty.title")} body={t("empty.body")} />
        ) : null}
        {groups.length > 0 ? (
          <ul className="divide-y divide-line">
            {groups.map((group) => (
              <li key={group.ticketId}>
                <NotificationEntry group={group} opening={isOpening(group)} onOpen={() => open(group)} />
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </div>
  );
}
