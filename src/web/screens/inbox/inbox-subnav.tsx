import type { ComponentType } from "react";
import { matchPath, useLocation, useSearchParams } from "react-router";
import { useTranslation } from "react-i18next";
import { AlarmClock, Bot, CheckCircle2, Clock, Inbox, Layers, MessagesSquare, User } from "lucide-react";
import type { InboxView } from "../../../shared/types";
import { useInboxCounts, useMailboxes, useTags } from "../../api/queries";
import { TagDot } from "../../components/badges";
import { Subnav, SubnavGroup, SubnavLink } from "../../shell/subnav";
import { inboxPath, inboxViews, readView } from "./links";

const viewIcons: Record<InboxView, ComponentType<{ className?: string }>> = {
  unassigned: Inbox,
  chats: MessagesSquare,
  mine: User,
  ai: Bot,
  all: Layers,
  pending: Clock,
  snoozed: AlarmClock,
  closed: CheckCircle2,
};

/** Views, mailboxes and tags, shown under Inbox in the app sidebar while the inbox is open. */
export function InboxSubnav() {
  const { t } = useTranslation("inbox");
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const match = matchPath("/inbox/:view/:ticketId?", location.pathname);
  const view = readView(match?.params.view);
  // The New conversation view isn't one of the views, so none of them shows as current there.
  const writingNew = location.pathname === "/inbox/new";
  const mailboxId = searchParams.get("mailbox") ?? undefined;
  const tagId = searchParams.get("tag") ?? undefined;

  const counts = useInboxCounts();
  const mailboxes = useMailboxes();
  const tags = useTags();

  return (
    <Subnav>
      <SubnavGroup label={t("sidebar.views")}>
        {inboxViews.map((item) => {
          const Icon = viewIcons[item];
          const count = item === "closed" ? undefined : counts.data?.[item];
          return (
            <SubnavLink key={item} to={inboxPath({ view: item, mailboxId })} active={view === item && !tagId && !writingNew}>
              <Icon className="size-3.5 shrink-0 opacity-80" />
              <span className="flex-1 truncate">{t(`views.${item}`)}</span>
              {count ? <span className="text-[11px] text-side-muted tabular-nums">{count}</span> : null}
            </SubnavLink>
          );
        })}
      </SubnavGroup>

      {mailboxes.data && mailboxes.data.length > 1 ? (
        <SubnavGroup label={t("sidebar.mailboxes")}>
          <SubnavLink to={inboxPath({ view })} active={!mailboxId}>
            <span className="flex-1 truncate">{t("sidebar.allMailboxes")}</span>
          </SubnavLink>
          {mailboxes.data.map((mailbox) => (
            <SubnavLink key={mailbox.id} to={inboxPath({ view, mailboxId: mailbox.id })} active={mailboxId === mailbox.id}>
              <span className="flex-1 truncate">{mailbox.name}</span>
            </SubnavLink>
          ))}
        </SubnavGroup>
      ) : null}

      {tags.data && tags.data.length > 0 ? (
        <SubnavGroup label={t("sidebar.tags")}>
          {tags.data.map((tag) => (
            <SubnavLink key={tag.id} to={inboxPath({ view: "all", tagId: tag.id })} active={tagId === tag.id}>
              <TagDot color={tag.color} />
              <span className="flex-1 truncate">{tag.name}</span>
            </SubnavLink>
          ))}
        </SubnavGroup>
      ) : null}
    </Subnav>
  );
}
