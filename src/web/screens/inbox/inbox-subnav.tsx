import type { ComponentType, ReactNode } from "react";
import { Link, matchPath, useLocation, useSearchParams } from "react-router";
import { useTranslation } from "react-i18next";
import { Bot, CheckCircle2, Clock, Inbox, Layers, MessagesSquare, User } from "lucide-react";
import type { InboxView } from "../../../shared/types";
import { useInboxCounts, useMailboxes, useTags } from "../../api/queries";
import { tagDotClass } from "../../components/badges";
import { cx } from "../../lib/cx";
import { inboxPath, inboxViews, readView } from "./links";

const viewIcons: Record<InboxView, ComponentType<{ className?: string }>> = {
  unassigned: Inbox,
  chats: MessagesSquare,
  mine: User,
  ai: Bot,
  all: Layers,
  pending: Clock,
  closed: CheckCircle2,
};

/** Views, mailboxes and tags, shown under Inbox in the app sidebar while the inbox is open. */
export function InboxSubnav() {
  const { t } = useTranslation("inbox");
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const match = matchPath("/inbox/:view/:ticketId?", location.pathname);
  const view = readView(match?.params.view);
  const mailboxId = searchParams.get("mailbox") ?? undefined;
  const tagId = searchParams.get("tag") ?? undefined;

  const counts = useInboxCounts();
  const mailboxes = useMailboxes();
  const tags = useTags();

  return (
    <div className="flex flex-col gap-4 pt-1 pb-2 pl-3 max-md:hidden">
      <Group label={t("sidebar.views")}>
        {inboxViews.map((item) => {
          const Icon = viewIcons[item];
          const count = item === "closed" ? undefined : counts.data?.[item];
          return (
            <SubLink key={item} to={inboxPath({ view: item, mailboxId })} active={view === item && !tagId}>
              <Icon className="size-3.5 shrink-0 opacity-80" />
              <span className="flex-1 truncate">{t(`views.${item}`)}</span>
              {count ? <span className="text-[11px] text-side-muted tabular-nums">{count}</span> : null}
            </SubLink>
          );
        })}
      </Group>

      {mailboxes.data && mailboxes.data.length > 1 ? (
        <Group label={t("sidebar.mailboxes")}>
          <SubLink to={inboxPath({ view })} active={!mailboxId}>
            <span className="flex-1 truncate">{t("sidebar.allMailboxes")}</span>
          </SubLink>
          {mailboxes.data.map((mailbox) => (
            <SubLink key={mailbox.id} to={inboxPath({ view, mailboxId: mailbox.id })} active={mailboxId === mailbox.id}>
              <span className="flex-1 truncate">{mailbox.name}</span>
            </SubLink>
          ))}
        </Group>
      ) : null}

      {tags.data && tags.data.length > 0 ? (
        <Group label={t("sidebar.tags")}>
          {tags.data.map((tag) => (
            <SubLink key={tag.id} to={inboxPath({ view: "all", tagId: tag.id })} active={tagId === tag.id}>
              <span className={cx("size-2 shrink-0 rounded-full", tagDotClass(tag.color))} aria-hidden="true" />
              <span className="flex-1 truncate">{tag.name}</span>
            </SubLink>
          ))}
        </Group>
      ) : null}
    </div>
  );
}

function Group({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-px">
      <p className="px-2.5 pb-1 text-[11px] font-medium text-side-muted">{label}</p>
      {children}
    </div>
  );
}

function SubLink({ to, active, children }: { to: string; active: boolean; children: ReactNode }) {
  return (
    <Link
      to={to}
      aria-current={active ? "page" : undefined}
      className={cx(
        "flex h-7 items-center gap-2 rounded-md px-2.5 text-[13px] transition-colors",
        active ? "bg-side-active font-medium text-white" : "text-side-text hover:bg-side-hover",
      )}
    >
      {children}
    </Link>
  );
}
