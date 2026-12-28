import { useTranslation } from "react-i18next";
import { BookOpen, Headset, Inbox, MessageSquareText, Tag as TagIcon, User, UsersRound } from "lucide-react";
import type { SavedReply, TicketSummary } from "../../shared/types";
import { TagChip } from "../components/badges";
import type { TrashKindDisplay } from "../extensions";
import { ChannelBadge } from "../screens/inbox/channel-badge";
import { ticketPath } from "../screens/inbox/links";
import { ArticleStatusBadge } from "../screens/kb/article-status-badge";

/** The open app's kinds of Trash, registered in core.tsx. Each tab's table shows these columns first. */

/** A record's name in bold, with a quieter line under it. */
function NameCell({ name, detail }: { name: string; detail?: string }) {
  return (
    <div className="flex min-w-0 flex-col">
      <span className="truncate font-medium text-ink">{name}</span>
      {detail ? <span className="truncate text-[13px] text-muted">{detail}</span> : null}
    </div>
  );
}

function ConversationCell({ ticket }: { ticket: TicketSummary }) {
  const { t } = useTranslation("inbox");
  return <NameCell name={ticket.subject} detail={t("ticket.number", { number: ticket.number })} />;
}

function MemberCount({ count }: { count: number }) {
  const { t } = useTranslation("people");
  return <>{t("teams.memberCount", { count })}</>;
}

function SavedReplyDetails({ reply }: { reply: SavedReply }) {
  const { t } = useTranslation("settings");
  return (
    <div className="flex flex-col gap-3">
      <p className="wrap-anywhere whitespace-pre-wrap text-ink">{reply.body}</p>
      <p className="text-[13px] text-muted">{t("savedReplies.usedCount", { count: reply.usageCount })}</p>
    </div>
  );
}

function firstLine(text: string): string {
  return text.split("\n")[0];
}

export const conversationTrash: TrashKindDisplay<"conversation"> = {
  kind: "conversation",
  labelKey: "trash:kinds.conversation.label",
  path: "conversations",
  permission: "deleteTickets",
  icon: Inbox,
  emptyTitleKey: "trash:kinds.conversation.empty",
  columns: [
    { labelKey: "trash:columns.conversation", render: (ticket) => <ConversationCell ticket={ticket} /> },
    { labelKey: "trash:columns.customer", render: (ticket) => ticket.customerName },
    { labelKey: "trash:columns.channel", render: (ticket) => <ChannelBadge channel={ticket.channel} /> },
  ],
  nameOf: (ticket) => ticket.subject,
  openPath: (ticket) => ticketPath(ticket.id, ticket.status, ticket.snoozedUntil),
  opensInTrash: true,
  order: 10,
};

export const articleTrash: TrashKindDisplay<"article"> = {
  kind: "article",
  labelKey: "trash:kinds.article.label",
  path: "articles",
  permission: "editKnowledgeBase",
  icon: BookOpen,
  emptyTitleKey: "trash:kinds.article.empty",
  columns: [
    { labelKey: "trash:columns.article", render: (article) => <NameCell name={article.title} /> },
    { labelKey: "trash:columns.status", render: (article) => <ArticleStatusBadge status={article.status} /> },
  ],
  nameOf: (article) => article.title,
  openPath: (article) => `/kb/articles/${article.id}`,
  opensInTrash: true,
  order: 20,
};

export const savedReplyTrash: TrashKindDisplay<"savedReply"> = {
  kind: "savedReply",
  labelKey: "trash:kinds.savedReply.label",
  path: "saved-replies",
  permission: "workTickets",
  icon: MessageSquareText,
  emptyTitleKey: "trash:kinds.savedReply.empty",
  columns: [{ labelKey: "trash:columns.savedReply", render: (reply) => <NameCell name={reply.name} detail={firstLine(reply.body)} /> }],
  nameOf: (reply) => reply.name,
  openPath: () => "/settings/saved-replies",
  trashDetails: { noticeKey: "trash:notice.savedReply", render: (reply) => <SavedReplyDetails reply={reply} /> },
  order: 30,
};

export const customerTrash: TrashKindDisplay<"customer"> = {
  kind: "customer",
  labelKey: "trash:kinds.customer.label",
  path: "customers",
  permission: "deleteTickets",
  icon: User,
  emptyTitleKey: "trash:kinds.customer.empty",
  columns: [
    { labelKey: "trash:columns.customer", render: (customer) => <NameCell name={customer.name} detail={customer.email} /> },
    { labelKey: "trash:columns.company", render: (customer) => customer.company ?? "–" },
  ],
  nameOf: (customer) => customer.name,
  openPath: (customer) => `/people/customers/${customer.id}`,
  opensInTrash: true,
  // Their conversations go with them, so the confirmation says how many.
  deleteForeverWarning: (customer) => {
    if (customer.conversationCount === 0) {
      return null;
    }
    return { key: "trash:deleteForever.customerBody", values: { count: customer.conversationCount } };
  },
  order: 40,
};

export const tagTrash: TrashKindDisplay<"tag"> = {
  kind: "tag",
  labelKey: "trash:kinds.tag.label",
  path: "tags",
  permission: "manageSettings",
  icon: TagIcon,
  emptyTitleKey: "trash:kinds.tag.empty",
  columns: [{ labelKey: "trash:columns.tag", render: (tag) => <TagChip name={tag.name} color={tag.color} /> }],
  nameOf: (tag) => tag.name,
  openPath: () => "/settings/tags",
  order: 50,
};

export const teamTrash: TrashKindDisplay<"team"> = {
  kind: "team",
  labelKey: "trash:kinds.team.label",
  path: "teams",
  permission: "manageTeam",
  icon: UsersRound,
  emptyTitleKey: "trash:kinds.team.empty",
  columns: [
    { labelKey: "trash:columns.team", render: (team) => <NameCell name={team.name} detail={team.description} /> },
    { labelKey: "trash:columns.members", render: (team) => <MemberCount count={team.memberIds.length} /> },
  ],
  nameOf: (team) => team.name,
  openPath: () => "/people/staff/teams",
  order: 60,
};

export const agentTrash: TrashKindDisplay<"agent"> = {
  kind: "agent",
  labelKey: "trash:kinds.agent.label",
  path: "agents",
  permission: "manageTeam",
  icon: Headset,
  emptyTitleKey: "trash:kinds.agent.empty",
  columns: [{ labelKey: "trash:columns.agent", render: (agent) => <NameCell name={agent.name} detail={agent.email} /> }],
  nameOf: (agent) => agent.name,
  openPath: () => "/people/staff/agents",
  restoredToastKey: "trash:kinds.agent.restored",
  order: 70,
};
