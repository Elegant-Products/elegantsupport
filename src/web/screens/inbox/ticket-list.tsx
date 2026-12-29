import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router";
import { useTranslation } from "react-i18next";
import { AlarmClock, PartyPopper, PencilLine, SearchX, SquarePen, X } from "lucide-react";
import type { Tag, TicketFilter, TicketSummary } from "../../../shared/types";
import { useDraftTicketIds, useInboxCounts, useTags, useTickets } from "../../api/queries";
import { Badge, PriorityBadge, TagChip } from "../../components/badges";
import { TextInput } from "../../components/fields";
import { IconButton } from "../../components/button";
import { EmptyState, SectionError, SkeletonRows } from "../../components/states";
import { formatDateTime, relativeTime } from "../../lib/format";
import { cx } from "../../lib/cx";
import { ChannelIcon } from "./channel-badge";
import { FirstRunEmptyState } from "./first-run-empty";
import { ReplyingIndicator } from "./ticket-presence";
import { waitingSince } from "../../../shared/inbox-views";
import { WaitingChip } from "./chat-status";
import { PresenceAvatar } from "../../components/presence";
import { inboxPath } from "./links";
import { useShortcut } from "../../shortcuts/handlers";
import { ShortcutHint } from "../../shortcuts/shortcut-hint";
import { SetupInboxLink } from "../../setup/setup-inbox-link";
import { hiddenInOnePane, listWidth, shownOnlyInOnePane } from "./inbox-layout";
import { SelectionCheckbox } from "../../components/toggles";
import { useTicketSelection, type TicketSelection } from "./use-ticket-selection";
import { useBulkActions } from "./use-bulk-actions";
import { useSelectionShortcuts } from "./use-selection-shortcuts";
import { BulkBar, BulkReportNotice } from "./bulk-bar";
import { LoadMore } from "../../components/load-more";

export function TicketList({ filter, selectedTicketId }: { filter: TicketFilter; selectedTicketId: string | undefined }) {
  const { t } = useTranslation("inbox");
  const tickets = useTickets(filter);
  const loadedTickets = tickets.data?.items;
  const tags = useTags();
  const activeTag = tags.data?.find((tag) => tag.id === filter.tagId);
  useTicketStepping(filter, loadedTickets, selectedTicketId);
  // Bulk actions: which tickets are ticked, what to do with them, and the keys that tick them.
  const selection = useTicketSelection(filter, loadedTickets ?? []);
  const bulk = useBulkActions(selection);
  useSelectionShortcuts(filter, loadedTickets ?? [], selectedTicketId, selection);
  const selecting = selection.selected.length > 0;

  return (
    <section
      aria-label={t("list.label")}
      className={cx("flex shrink-0 flex-col border-r border-line bg-surface", listWidth, selectedTicketId && hiddenInOnePane)}
    >
      <SetupInboxLink className={shownOnlyInOnePane} />
      {selecting ? (
        <BulkBar selection={selection} bulk={bulk} tags={tags.data ?? []} />
      ) : (
        <ListHeader filter={filter} count={tickets.data?.total} activeTag={activeTag} selection={selection} />
      )}
      {bulk.report ? <BulkReportNotice report={bulk.report} onDismiss={bulk.dismissReport} /> : null}
      <div className="min-h-0 flex-1 overflow-y-auto">
        <ListBody
          filter={filter}
          selectedTicketId={selectedTicketId}
          tickets={loadedTickets}
          tags={tags.data ?? []}
          selection={selection}
          isPending={tickets.isPending}
          retry={() => void tickets.refetch()}
          retrying={tickets.isFetching}
        />
        <LoadMore
          shown={loadedTickets?.length ?? 0}
          total={tickets.data?.total ?? 0}
          hasMore={tickets.hasNextPage}
          loading={tickets.isFetchingNextPage}
          failed={tickets.isFetchNextPageError}
          onLoadMore={() => void tickets.fetchNextPage()}
        />
      </div>
    </section>
  );
}

/** Alt+↓ and Alt+↑ (or the agent's own keys) open the next and previous ticket in the list. */
function useTicketStepping(filter: TicketFilter, tickets: TicketSummary[] | undefined, selectedTicketId: string | undefined) {
  const navigate = useNavigate();

  function step(direction: 1 | -1) {
    if (!tickets || tickets.length === 0) {
      return;
    }
    const currentIndex = tickets.findIndex((ticket) => ticket.id === selectedTicketId);
    let nextIndex = currentIndex + direction;
    if (currentIndex === -1) {
      nextIndex = 0;
    }
    const next = tickets[nextIndex];
    if (next) {
      navigate(inboxPath(filter, next.id));
    }
  }

  useShortcut("ticket.next", () => step(1));
  useShortcut("ticket.previous", () => step(-1));
}

interface ListHeaderProps {
  filter: TicketFilter;
  count: number | undefined;
  activeTag: Tag | undefined;
  selection: TicketSelection;
}

function ListHeader({ filter, count, activeTag, selection }: ListHeaderProps) {
  const { t } = useTranslation("inbox");
  const navigate = useNavigate();
  const [search, setSearch] = useState(filter.search ?? "");

  // Keep the box in step when the search changes from the top bar.
  useEffect(() => {
    setSearch(filter.search ?? "");
  }, [filter.search]);

  function submit(event: FormEvent) {
    event.preventDefault();
    navigate(inboxPath({ ...filter, search: search.trim() || undefined }));
  }

  return (
    <div className="flex flex-col gap-3 border-b border-line px-4 pt-4 pb-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1">
          {count ? <SelectionCheckbox checked={selection.headerState} label={t("bulk:selectAll")} onToggle={() => selection.toggleAll()} /> : null}
          <h1 className="min-w-0 truncate text-base font-semibold">{t(`views.${filter.view}`)}</h1>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {count !== undefined ? <span className="text-xs text-muted">{t("list.count", { count })}</span> : null}
          <IconButton size="small" label={t("list.newConversation")} onClick={() => navigate("/inbox/new")}>
            <SquarePen className="size-4" aria-hidden="true" />
            <ShortcutHint actionId="create.conversation" />
          </IconButton>
        </div>
      </div>
      <form role="search" onSubmit={submit}>
        <TextInput
          search
          compact
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder={t("list.search")}
          aria-label={t("list.search")}
        />
      </form>
      {filter.search ? (
        <FilterNote
          text={t("list.searchingFor", { search: filter.search })}
          clearLabel={t("list.clearSearch")}
          clearTo={inboxPath({ ...filter, search: undefined })}
        />
      ) : null}
      {activeTag ? (
        <FilterNote
          text={t("list.filteredBy", { name: activeTag.name })}
          clearLabel={t("list.clearFilter")}
          clearTo={inboxPath({ ...filter, tagId: undefined })}
        />
      ) : null}
    </div>
  );
}

function FilterNote({ text, clearLabel, clearTo }: { text: string; clearLabel: string; clearTo: string }) {
  const navigate = useNavigate();
  return (
    <div className="flex items-center justify-between gap-2 rounded-md bg-sunken py-0.5 pr-0.5 pl-2.5 text-[13px] text-text">
      <span className="truncate">{text}</span>
      <IconButton label={clearLabel} size="small" onClick={() => navigate(clearTo)}>
        <X className="size-3.5" />
      </IconButton>
    </div>
  );
}

interface ListBodyProps {
  filter: TicketFilter;
  selectedTicketId: string | undefined;
  tickets: TicketSummary[] | undefined;
  tags: Tag[];
  selection: TicketSelection;
  isPending: boolean;
  retry: () => void;
  retrying: boolean;
}

function ListBody({ filter, selectedTicketId, tickets, tags, selection, isPending, retry, retrying }: ListBodyProps) {
  const { t } = useTranslation("inbox");
  // While the counts load or if they fail, an empty view keeps its usual text.
  const counts = useInboxCounts();
  // The labels are an extra: if they fail to load, the list shows without them.
  const draftTicketIds = useDraftTicketIds();
  const neverHadConversations = counts.data?.hasConversations === false;

  if (isPending) {
    return <SkeletonRows rows={7} />;
  }
  // A list that has loaded stays on screen when a later refresh fails; the next refresh brings it up to date.
  if (!tickets) {
    return <SectionError what={t("list.label")} onRetry={retry} retrying={retrying} className="m-4" />;
  }
  if (tickets.length === 0 && filter.search) {
    return <EmptyState icon={<SearchX className="size-5" />} title={t("empty.search.title", { search: filter.search })} body={t("empty.search.body")} />;
  }
  if (tickets.length === 0 && neverHadConversations) {
    return <FirstRunEmptyState />;
  }
  if (tickets.length === 0) {
    const icon = filter.view === "unassigned" ? <PartyPopper className="size-5" /> : undefined;
    return <EmptyState icon={icon} title={t(`empty.${filter.view}.title`)} body={t(`empty.${filter.view}.body`)} />;
  }

  const selecting = selection.selected.length > 0;
  return (
    <ul className="flex flex-col">
      {tickets.map((ticket) => (
        <li key={ticket.id} className="group relative">
          <RowCheckbox ticket={ticket} selection={selection} alwaysShown={selecting} />
          <TicketRow
            ticket={ticket}
            tags={tags}
            selected={ticket.id === selectedTicketId}
            ticked={selection.isSelected(ticket.id)}
            hasDraft={draftTicketIds.data?.includes(ticket.id) ?? false}
            checkboxShown={selecting}
            to={inboxPath(filter, ticket.id)}
          />
        </li>
      ))}
    </ul>
  );
}

/** "Until 23 Oct, 9:00", on a snoozed ticket's row. */
function SnoozedChip({ until }: { until: string }) {
  const { t } = useTranslation("inbox");
  return (
    <Badge>
      <AlarmClock className="size-3" aria-hidden="true" />
      {t("snooze.badge", { time: formatDateTime(until) })}
    </Badge>
  );
}

/** On a ticket with an unsent reply or note of yours. */
function DraftChip() {
  const { t } = useTranslation("inbox");
  return (
    <Badge tone="info">
      <PencilLine className="size-3" aria-hidden="true" />
      {t("list.draft")}
    </Badge>
  );
}

/**
 * The row's tick box sits over the avatar: it shows on hover or focus, and on
 * every row once anything is selected. On a phone, tapping the avatar ticks it.
 */
function RowCheckbox({ ticket, selection, alwaysShown }: { ticket: TicketSummary; selection: TicketSelection; alwaysShown: boolean }) {
  const { t } = useTranslation("bulk");
  return (
    <SelectionCheckbox
      checked={selection.isSelected(ticket.id)}
      label={t("selectTicket", { number: ticket.number, name: ticket.customerName })}
      onToggle={(shiftKey) => selection.toggle(ticket.id, shiftKey)}
      className={cx("absolute top-3 left-4 z-10", !alwaysShown && "opacity-0 group-hover:opacity-100 focus-visible:opacity-100")}
    />
  );
}

/** The avatar steps aside for the tick box whenever the box shows. */
function avatarClasses(checkboxShown: boolean): string {
  if (checkboxShown) {
    return "invisible";
  }
  return "group-hover:invisible group-has-[button:focus-visible]:invisible";
}

function rowBackground(selected: boolean, ticked: boolean): string {
  if (selected || ticked) {
    return "bg-brand-50 hover:bg-brand-100";
  }
  return "hover:bg-paper";
}

interface TicketRowProps {
  ticket: TicketSummary;
  tags: Tag[];
  /** The ticket open beside the list. */
  selected: boolean;
  /** Ticked for a bulk action. */
  ticked: boolean;
  /** The signed-in agent has an unsent reply or note on it. */
  hasDraft: boolean;
  checkboxShown: boolean;
  to: string;
}

function TicketRow({ ticket, tags, selected, ticked, hasDraft, checkboxShown, to }: TicketRowProps) {
  const { t } = useTranslation("inbox");
  const ticketTags = tags.filter((tag) => ticket.tagIds.includes(tag.id));
  const since = waitingSince(ticket);
  const customerOnline = ticket.chat?.customerOnline ?? false;
  // Only a customer on a live chat right now gets a presence dot.
  const presence = customerOnline ? { online: true, label: t("chat.presence.online") } : null;
  const unreadLabel = ticket.unread ? t("list.unread") : undefined;
  const loudPriority = ticket.priority === "high" || ticket.priority === "urgent";
  // The open ticket shows its draft in the reply box, so its row doesn't change height while the agent types.
  const showDraft = hasDraft && !selected;
  const showBadges = showDraft || ticketTags.length > 0 || loudPriority || since !== null || ticket.snoozedUntil !== null;

  return (
    <Link
      to={to}
      aria-current={selected ? "true" : undefined}
      className={cx("flex gap-3 border-b border-line px-4 py-3 transition-colors", rowBackground(selected, ticked))}
    >
      <div className={cx("self-start", avatarClasses(checkboxShown))}>
        <PresenceAvatar name={ticket.customerName} presence={presence} unreadLabel={unreadLabel} />
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <div className="flex items-baseline justify-between gap-2">
          <span className="flex min-w-0 items-center gap-1.5">
            <span className={cx("truncate text-[13px]", ticket.unread ? "font-semibold text-ink" : "font-medium text-text")}>{ticket.customerName}</span>
            <ChannelIcon channel={ticket.channel} />
            <ReplyingIndicator ticketId={ticket.id} />
          </span>
          <span className="shrink-0 text-xs text-muted">{relativeTime(ticket.lastMessageAt, t)}</span>
        </div>
        <p className={cx("truncate text-[13px]", ticket.unread ? "font-semibold text-ink" : "text-ink")}>{ticket.subject}</p>
        <p className="line-clamp-2 text-[13px] text-muted">{ticket.preview}</p>
        {showBadges ? (
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
            {showDraft ? <DraftChip /> : null}
            {since ? <WaitingChip since={since} /> : null}
            {ticket.snoozedUntil ? <SnoozedChip until={ticket.snoozedUntil} /> : null}
            <PriorityBadge priority={ticket.priority} />
            {ticketTags.map((tag) => (
              <TagChip key={tag.id} name={tag.name} color={tag.color} />
            ))}
          </div>
        ) : null}
      </div>
    </Link>
  );
}
