import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router";
import { Bot, Check, ChevronDown, Plus, Trash2, UserMinus } from "lucide-react";
import { ChannelBadge } from "./channel-badge";
import { ChatPresence } from "./chat-status";
import type { Agent, Assignee, Ticket, TicketPriority, TicketStatus } from "../../../shared/types";
import { useAgents, useCurrentAgent, useTags, useTickets, useUpdateTicket } from "../../api/queries";
import type { TicketPatch } from "../../api";
import { Avatar, StatusBadge, TagChip, TagDot } from "../../components/badges";
import { Button, IconButton } from "../../components/button";
import { Menu, MenuDivider, MenuItem, MenuLabel } from "../../components/menu";
import { useToast } from "../../components/toast";
import { InlineMessage } from "../../components/states";
import { cx } from "../../lib/cx";
import { useShortcut } from "../../shortcuts/handlers";
import { ShortcutHint } from "../../shortcuts/shortcut-hint";
import { useTrashActions } from "../../trash/use-trash-actions";
import { pathAfterLeaving } from "./links";
import { useInboxFilter } from "./use-inbox-filter";

const statuses: TicketStatus[] = ["open", "pending", "closed"];
const priorities: TicketPriority[] = ["low", "normal", "high", "urgent"];

/** Subject, and the controls that change the ticket: status, owner, priority, tags, and Move to trash. */
export function TicketHeader({ ticket }: { ticket: Ticket }) {
  const { t } = useTranslation("inbox");
  const navigate = useNavigate();
  const updateTicket = useUpdateTicket();
  const { showToast } = useToast();
  const me = useCurrentAgent();
  const filter = useInboxFilter();
  const listedTickets = useTickets(filter);
  const trash = useTrashActions();

  function update(patch: TicketPatch, successMessage: string) {
    updateTicket.mutate({ ticketId: ticket.id, patch }, { onSuccess: () => showToast(successMessage) });
  }

  function close() {
    update({ status: "closed" }, t("ticket.statusChanged", { status: t("common:status.closed") }));
  }

  function reopen() {
    update({ status: "open" }, t("ticket.statusChanged", { status: t("common:status.open") }));
  }

  function assignToMe() {
    if (me.data) {
      update({ assignee: { kind: "agent", agentId: me.data.id } }, t("ticket.assigned", { name: me.data.name }));
    }
  }

  function closeOrReopen() {
    if (ticket.status === "closed") {
      reopen();
      return;
    }
    close();
  }

  function moveToTrash() {
    // Worked out now, while the ticket is still in the list.
    const nextPath = pathAfterLeaving(filter, listedTickets.data ?? [], ticket.id);
    void trash.moveToTrash({ kind: "conversation", id: ticket.id, name: ticket.subject }, () => navigate(nextPath));
  }

  useShortcut("ticket.close", closeOrReopen);
  useShortcut("ticket.assignToMe", assignToMe);

  return (
    <div className="flex flex-col gap-3 border-b border-line bg-surface px-6 py-4 max-sm:px-4">
      <div className="flex items-start gap-2">
        <TicketTitle ticket={ticket} />
        {ticket.status === "closed" ? (
          <Button size="small" onClick={reopen}>
            {t("ticket.reopen")}
            <ShortcutHint actionId="ticket.close" />
          </Button>
        ) : (
          <Button size="small" variant="primary" icon={<Check className="size-4" />} onClick={close}>
            {t("ticket.close")}
            <ShortcutHint actionId="ticket.close" />
          </Button>
        )}
        <IconButton size="small" label={t("trash:actions.move")} onClick={moveToTrash} disabled={trash.isMoving}>
          <Trash2 className="size-4" aria-hidden="true" />
        </IconButton>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <ChannelBadge channel={ticket.channel} />
        {ticket.chat ? <ChatPresence chat={ticket.chat} /> : null}
        <StatusMenu ticket={ticket} onChange={(status) => update({ status }, t("ticket.statusChanged", { status: t(`common:status.${status}`) }))} />
        <AssigneeMenu ticket={ticket} onChange={(assignee, message) => update({ assignee }, message)} />
        <PriorityMenu ticket={ticket} onChange={(priority) => update({ priority }, t("ticket.statusChanged", { status: t(`common:priority.${priority}`) }))} />
        <span className="mx-1 h-5 w-px bg-line" aria-hidden="true" />
        <TagEditor ticket={ticket} onChange={(tagIds) => updateTicket.mutate({ ticketId: ticket.id, patch: { tagIds } })} />
      </div>
      {updateTicket.isError ? <InlineMessage tone="error">{t("ticket.updateFailed")}</InlineMessage> : null}
      {trash.error ? <InlineMessage tone="error">{trash.error}</InlineMessage> : null}
    </div>
  );
}

/** The ticket's subject and number. */
export function TicketTitle({ ticket }: { ticket: Ticket }) {
  const { t } = useTranslation("inbox");
  return (
    <h2 className="min-w-0 flex-1 text-base leading-snug font-semibold">
      {ticket.subject} <span className="font-normal text-muted">{t("ticket.number", { number: ticket.number })}</span>
    </h2>
  );
}

function StatusMenu({ ticket, onChange }: { ticket: Ticket; onChange: (status: TicketStatus) => void }) {
  const { t } = useTranslation("inbox");
  return (
    <Menu
      width={180}
      trigger={(props) => (
        <button
          type="button"
          {...props}
          aria-label={t("ticket.status")}
          className="flex h-control-sm items-center gap-1.5 rounded-control px-1.5 hover:bg-sunken"
        >
          <StatusBadge status={ticket.status} />
          <ChevronDown className="size-3.5 text-muted" aria-hidden="true" />
        </button>
      )}
    >
      {statuses.map((status) => (
        <MenuItem key={status} selected={ticket.status === status} onSelect={() => onChange(status)}>
          {t(`common:status.${status}`)}
        </MenuItem>
      ))}
    </Menu>
  );
}

function AssigneeMenu({ ticket, onChange }: { ticket: Ticket; onChange: (assignee: Assignee, message: string) => void }) {
  const { t } = useTranslation("inbox");
  const agents = useAgents();
  const me = useCurrentAgent();
  const activeAgents = agents.data?.filter((agent) => agent.status === "active") ?? [];
  const assignedAgent = findAssignedAgent(ticket.assignee, activeAgents);

  function labelFor(): string {
    if (ticket.assignee.kind === "ai") {
      return t("common:assignee.ai");
    }
    if (assignedAgent) {
      return assignedAgent.name;
    }
    return t("common:assignee.none");
  }

  return (
    <Menu
      width={240}
      trigger={(props) => (
        <Button {...props} size="small" variant="ghost" aria-label={`${t("ticket.assign")}: ${labelFor()}`}>
          {ticket.assignee.kind === "ai" ? <Avatar name="AI" ai size={20} /> : null}
          {assignedAgent ? <Avatar name={assignedAgent.name} size={20} /> : null}
          {ticket.assignee.kind === "none" ? <UserMinus className="size-4 text-muted" /> : null}
          <span className={cx(ticket.assignee.kind === "none" && "text-muted")}>{labelFor()}</span>
          <ChevronDown className="size-3.5 text-muted" />
          <ShortcutHint actionId="ticket.assignToMe" />
        </Button>
      )}
    >
      <MenuLabel>{t("ticket.assignTo")}</MenuLabel>
      {activeAgents.map((agent) => (
        <MenuItem
          key={agent.id}
          icon={<Avatar name={agent.name} size={20} />}
          selected={ticket.assignee.kind === "agent" && ticket.assignee.agentId === agent.id}
          onSelect={() => onChange({ kind: "agent", agentId: agent.id }, t("ticket.assigned", { name: agent.name }))}
        >
          {agent.id === me.data?.id ? t("common:assignee.you", { name: agent.name }) : agent.name}
        </MenuItem>
      ))}
      <MenuItem
        icon={<Bot className="size-4" />}
        selected={ticket.assignee.kind === "ai"}
        onSelect={() => onChange({ kind: "ai" }, t("ticket.assigned", { name: t("common:assignee.ai") }))}
      >
        {t("common:assignee.ai")}
      </MenuItem>
      <MenuDivider />
      <MenuItem
        icon={<UserMinus className="size-4" />}
        selected={ticket.assignee.kind === "none"}
        onSelect={() => onChange({ kind: "none" }, t("ticket.unassigned"))}
      >
        {t("common:assignee.none")}
      </MenuItem>
    </Menu>
  );
}

/** The agent the ticket is assigned to, when it is assigned to one of these agents. */
function findAssignedAgent(assignee: Assignee, agents: Agent[]): Agent | undefined {
  if (assignee.kind !== "agent") {
    return undefined;
  }
  return agents.find((agent) => agent.id === assignee.agentId);
}

function PriorityMenu({ ticket, onChange }: { ticket: Ticket; onChange: (priority: TicketPriority) => void }) {
  const { t } = useTranslation("inbox");
  return (
    <Menu
      width={160}
      trigger={(props) => (
        <Button {...props} size="small" variant="ghost" aria-label={`${t("ticket.priority")}: ${t(`common:priority.${ticket.priority}`)}`}>
          <span className={cx("size-2 rounded-full", priorityDot(ticket.priority))} aria-hidden="true" />
          {t(`common:priority.${ticket.priority}`)}
          <ChevronDown className="size-3.5 text-muted" />
        </Button>
      )}
    >
      {priorities.map((priority) => (
        <MenuItem
          key={priority}
          selected={ticket.priority === priority}
          onSelect={() => onChange(priority)}
          icon={<span className={cx("size-2 rounded-full", priorityDot(priority))} />}
        >
          {t(`common:priority.${priority}`)}
        </MenuItem>
      ))}
    </Menu>
  );
}

function priorityDot(priority: TicketPriority): string {
  if (priority === "urgent") {
    return "bg-danger";
  }
  if (priority === "high") {
    return "bg-warn";
  }
  return "bg-line-strong";
}

function TagEditor({ ticket, onChange }: { ticket: Ticket; onChange: (tagIds: string[]) => void }) {
  const { t } = useTranslation("inbox");
  const tags = useTags();
  const applied = tags.data?.filter((tag) => ticket.tagIds.includes(tag.id)) ?? [];
  const available = tags.data?.filter((tag) => !ticket.tagIds.includes(tag.id)) ?? [];

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {applied.map((tag) => (
        <TagChip
          key={tag.id}
          name={tag.name}
          color={tag.color}
          removeLabel={t("ticket.removeTag", { name: tag.name })}
          onRemove={() => onChange(ticket.tagIds.filter((id) => id !== tag.id))}
        />
      ))}
      <Menu
        width={200}
        trigger={(props) => (
          <Button {...props} size="small" variant="ghost" icon={<Plus className="size-3.5" />}>
            {t("ticket.addTag")}
          </Button>
        )}
      >
        {available.length === 0 ? <p className="px-2 py-2 text-[13px] text-muted">{t("ticket.noTagsLeft")}</p> : null}
        {available.map((tag) => (
          <MenuItem key={tag.id} icon={<TagDot color={tag.color} />} onSelect={() => onChange([...ticket.tagIds, tag.id])}>
            {tag.name}
          </MenuItem>
        ))}
      </Menu>
    </div>
  );
}
