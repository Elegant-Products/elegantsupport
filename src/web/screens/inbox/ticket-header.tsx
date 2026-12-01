import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router";
import { AlarmClock, Check, ChevronDown, Ellipsis, Merge, Trash2 } from "lucide-react";
import type { Ticket } from "../../../shared/types";
import { useCurrentAgent, useTickets } from "../../api/queries";
import { Button, IconButton } from "../../components/button";
import { errorMessage } from "../../lib/validation";
import { InlineMessage } from "../../components/states";
import { Menu, MenuItem } from "../../components/menu";
import { formatDateTime } from "../../lib/format";
import { MergeModal } from "./merge-modal";
import { SnoozeModal } from "./snooze-modal";
import { cx } from "../../lib/cx";
import { useShortcut } from "../../shortcuts/handlers";
import { ShortcutHint } from "../../shortcuts/shortcut-hint";
import { useTrashActions } from "../../trash/use-trash-actions";
import { ChannelBadge } from "./channel-badge";
import { ChatPresence } from "./chat-status";
import { pathAfterLeaving } from "./links";
import { TicketProperties } from "./ticket-properties";
import { TicketPresenceBadge } from "./ticket-presence";
import { useInboxFilter } from "./use-inbox-filter";
import { useTicketChanges } from "./use-ticket-changes";
import { hiddenWhenWide } from "./inbox-layout";
import { useCanTrash } from "../../lib/permissions";

/**
 * One line: the subject and number, the channel and the customer's presence,
 * then Close (or Reopen), Move to trash and the ⋯ menu (Snooze, Merge). While
 * the ticket is snoozed, a line under the title says until when. The ticket's properties live in
 * the conversation sidebar; while the inbox is too narrow for it, the Details
 * button opens the same card under the header.
 */
export function TicketHeader({ ticket }: { ticket: Ticket }) {
  const { t } = useTranslation("inbox");
  const navigate = useNavigate();
  const changes = useTicketChanges(ticket.id);
  const me = useCurrentAgent();
  const filter = useInboxFilter();
  const listedTickets = useTickets(filter);
  const trash = useTrashActions();
  const canTrash = useCanTrash("conversation");
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [openModal, setOpenModal] = useState<"snooze" | "merge" | null>(null);

  function assignToMe() {
    if (me.data) {
      changes.assign({ kind: "agent", agentId: me.data.id }, me.data.name);
    }
  }

  function closeOrReopen() {
    if (ticket.status === "closed") {
      changes.setStatus("open");
      return;
    }
    changes.setStatus("closed");
  }

  /** Snoozing moves on to the next ticket, as the snoozed one leaves this view. In Snoozed itself it stays. */
  function afterSnoozing(nextPath: string) {
    if (filter.view !== "snoozed") {
      navigate(nextPath);
    }
  }

  function moveToTrash() {
    // Worked out now, while the ticket is still in the list.
    const nextPath = pathAfterLeaving(filter, listedTickets.data?.items ?? [], ticket.id);
    void trash.moveToTrash({ kind: "conversation", id: ticket.id, name: ticket.subject }, () => navigate(nextPath));
  }

  useShortcut("ticket.close", closeOrReopen);
  useShortcut("ticket.assignToMe", assignToMe);

  return (
    <div className="flex flex-col gap-3 border-b border-line bg-surface px-(--es-column-gutter) py-3">
      {/* The title and its badges keep at least 11rem beside the buttons; when the line is tighter, the buttons wrap under them.
          Inside, the title keeps at least 12rem where it can, and the badges wrap under it when the line is tight. */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <div className="flex min-w-44 flex-1 flex-wrap items-center gap-x-2 gap-y-1">
          <div className="min-w-0 grow basis-48">
            <TicketTitle ticket={ticket} />
          </div>
          <ChannelBadge channel={ticket.channel} />
          {ticket.chat ? <ChatPresence chat={ticket.chat} /> : null}
          <TicketPresenceBadge ticketId={ticket.id} />
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <CloseOrReopenButton closed={ticket.status === "closed"} onClick={closeOrReopen} />
          {canTrash ? (
            <IconButton size="small" label={t("trash:actions.move")} onClick={moveToTrash} disabled={trash.isMoving}>
              <Trash2 className="size-4" aria-hidden="true" />
            </IconButton>
          ) : null}
          <TicketActionsMenu onSnooze={() => setOpenModal("snooze")} onMerge={() => setOpenModal("merge")} />
          <DetailsToggle open={detailsOpen} onToggle={() => setDetailsOpen((value) => !value)} />
        </div>
      </div>
      {ticket.snoozedUntil ? <SnoozedNotice until={ticket.snoozedUntil} onWake={changes.unsnooze} /> : null}
      {detailsOpen ? (
        <div className={cx("max-w-sm", hiddenWhenWide)}>
          <TicketProperties ticket={ticket} />
        </div>
      ) : null}
      {changes.error ? <InlineMessage tone="error">{errorMessage(changes.error, t("ticket.updateFailed"))}</InlineMessage> : null}
      {trash.error ? <InlineMessage tone="error">{trash.error}</InlineMessage> : null}
      {openModal === "snooze" ? (
        <SnoozeModal
          ticket={ticket}
          open
          onClose={() => setOpenModal(null)}
          onSnoozed={() => afterSnoozing(pathAfterLeaving(filter, listedTickets.data?.items ?? [], ticket.id))}
        />
      ) : null}
      {openModal === "merge" ? <MergeModal tickets={[ticket]} open onClose={() => setOpenModal(null)} /> : null}
    </div>
  );
}

/** The ⋯ menu: the less frequent things to do with a ticket. */
function TicketActionsMenu({ onSnooze, onMerge }: { onSnooze: () => void; onMerge: () => void }) {
  const { t } = useTranslation("inbox");
  return (
    <Menu
      align="end"
      trigger={(props) => (
        <IconButton {...props} size="small" label={t("ticket.moreActions")}>
          <Ellipsis className="size-4" aria-hidden="true" />
        </IconButton>
      )}
    >
      <MenuItem icon={<AlarmClock className="size-4" />} onSelect={onSnooze}>
        {t("snooze.menu")}
      </MenuItem>
      <MenuItem icon={<Merge className="size-4" />} onSelect={onMerge}>
        {t("merge.menu")}
      </MenuItem>
    </Menu>
  );
}

/** Under the title while the ticket is snoozed: until when, and Unsnooze to bring it back now. */
function SnoozedNotice({ until, onWake }: { until: string; onWake: () => void }) {
  const { t } = useTranslation("inbox");
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-text">
      <span className="inline-flex items-center gap-1.5">
        <AlarmClock className="size-4 text-muted" aria-hidden="true" />
        {t("snooze.until", { time: formatDateTime(until) })}
      </span>
      <Button size="small" variant="ghost" onClick={onWake}>
        {t("snooze.wake")}
      </Button>
    </div>
  );
}

/** The ticket's subject and number. A long subject is cut short so the number and badges stay on the line. */
export function TicketTitle({ ticket }: { ticket: Ticket }) {
  const { t } = useTranslation("inbox");
  return (
    <h2 title={ticket.subject} className="flex min-w-0 items-baseline gap-1.5 text-base leading-snug font-semibold">
      <span className="truncate">{ticket.subject}</span>
      <span className="shrink-0 font-normal text-muted">{t("ticket.number", { number: ticket.number })}</span>
    </h2>
  );
}

function CloseOrReopenButton({ closed, onClick }: { closed: boolean; onClick: () => void }) {
  const { t } = useTranslation("inbox");
  if (closed) {
    return (
      <Button size="small" onClick={onClick}>
        {t("ticket.reopen")}
        <ShortcutHint actionId="ticket.close" />
      </Button>
    );
  }
  return (
    <Button size="small" variant="primary" icon={<Check className="size-4" />} onClick={onClick}>
      {t("ticket.close")}
      <ShortcutHint actionId="ticket.close" />
    </Button>
  );
}

/** Shows the properties card under the header while the inbox is too narrow for the conversation sidebar. */
function DetailsToggle({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  const { t } = useTranslation("inbox");
  return (
    <Button
      size="small"
      variant="ghost"
      className={hiddenWhenWide}
      aria-expanded={open}
      onClick={onToggle}
      icon={<ChevronDown className={cx("size-3.5 transition-transform", open && "rotate-180")} aria-hidden="true" />}
    >
      {t("ticket.details")}
    </Button>
  );
}
