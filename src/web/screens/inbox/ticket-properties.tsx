import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import { Info, UserMinus } from "lucide-react";
import type { Agent, Assignee, Ticket, TicketPriority, TicketStatus } from "../../../shared/types";
import { useAgents, useCurrentAgent } from "../../api/queries";
import { Avatar } from "../../components/badges";
import { PropertyList } from "../../components/property-list";
import { SidebarCard } from "../../components/sidebar-card";
import { Select, type SelectOption } from "../../components/select";
import { InlineMessage } from "../../components/states";
import { cx } from "../../lib/cx";
import { ShortcutHint } from "../../shortcuts/shortcut-hint";
import { TicketTagsRow } from "./ticket-tags-row";
import { useTicketChanges } from "./use-ticket-changes";

const statuses: TicketStatus[] = ["open", "pending", "closed"];
const priorities: TicketPriority[] = ["low", "normal", "high", "urgent"];

const statusDotClasses: Record<TicketStatus, string> = { open: "bg-brand-500", pending: "bg-warn", closed: "bg-line-strong" };
const priorityDotClasses: Record<TicketPriority, string> = { low: "bg-line-strong", normal: "bg-line-strong", high: "bg-warn", urgent: "bg-danger" };

/** The Agent dropdown's values for the two choices that aren't an agent. */
const AI_VALUE = "ai";
const NONE_VALUE = "none";

/**
 * The Overview card: the ticket's Status, Priority, Agent and Tags, one row
 * each. It tops the conversation sidebar; narrower screens open it from the
 * header's Details button.
 */
export function TicketProperties({ ticket }: { ticket: Ticket }) {
  const { t } = useTranslation("inbox");
  const changes = useTicketChanges(ticket.id);

  return (
    <SidebarCard title={t("details.overview")} icon={<Info className="size-4" />}>
      <PropertyList>
        <Select variant="row" label={t("ticket.status")} value={ticket.status} options={statusOptions(t)} onChange={changes.setStatus} />
        <Select variant="row" label={t("ticket.priority")} value={ticket.priority} options={priorityOptions(t)} onChange={changes.setPriority} />
        <AgentRow ticket={ticket} changes={changes} />
        <TicketTagsRow ticket={ticket} onChange={changes.setTags} />
      </PropertyList>
      {changes.failed ? (
        <div className="px-2.5 pb-2">
          <InlineMessage tone="error">{t("ticket.updateFailed")}</InlineMessage>
        </div>
      ) : null}
    </SidebarCard>
  );
}

function Dot({ className }: { className: string }) {
  return <span className={cx("size-2 rounded-full", className)} aria-hidden="true" />;
}

function statusOptions(t: TFunction): SelectOption<TicketStatus>[] {
  const options: SelectOption<TicketStatus>[] = [];
  for (const status of statuses) {
    options.push({ value: status, label: t(`common:status.${status}`), icon: <Dot className={statusDotClasses[status]} /> });
  }
  return options;
}

function priorityOptions(t: TFunction): SelectOption<TicketPriority>[] {
  const options: SelectOption<TicketPriority>[] = [];
  for (const priority of priorities) {
    options.push({ value: priority, label: t(`common:priority.${priority}`), icon: <Dot className={priorityDotClasses[priority]} /> });
  }
  return options;
}

function agentValue(agentId: string): string {
  return `agent:${agentId}`;
}

/** The Agent dropdown's value for who the ticket is assigned to. */
function assigneeValue(assignee: Assignee): string {
  if (assignee.kind === "agent") {
    return agentValue(assignee.agentId);
  }
  if (assignee.kind === "ai") {
    return AI_VALUE;
  }
  return NONE_VALUE;
}

function agentOptions(agents: Agent[], myId: string | undefined, t: TFunction): SelectOption[] {
  const options: SelectOption[] = [];
  for (const agent of agents) {
    let label = agent.name;
    if (agent.id === myId) {
      label = t("common:assignee.you", { name: agent.name });
    }
    options.push({ value: agentValue(agent.id), label, icon: <Avatar name={agent.name} size={20} /> });
  }
  options.push({ value: AI_VALUE, label: t("common:assignee.ai"), icon: <Avatar name="AI" ai size={20} /> });
  options.push({ value: NONE_VALUE, label: t("common:assignee.none"), icon: <UserMinus className="size-4" /> });
  return options;
}

type TicketChanges = ReturnType<typeof useTicketChanges>;

/** Who the ticket is assigned to: an active agent, the AI teammate, or nobody. Shift+M (assign to me) shows its key here. */
function AgentRow({ ticket, changes }: { ticket: Ticket; changes: TicketChanges }) {
  const { t } = useTranslation("inbox");
  const agents = useAgents();
  const me = useCurrentAgent();
  const activeAgents = agents.data?.filter((agent) => agent.status === "active") ?? [];

  function pick(value: string) {
    if (value === AI_VALUE) {
      changes.assign({ kind: "ai" }, t("common:assignee.ai"));
      return;
    }
    if (value === NONE_VALUE) {
      changes.unassign();
      return;
    }
    const agent = activeAgents.find((candidate) => agentValue(candidate.id) === value);
    if (agent) {
      changes.assign({ kind: "agent", agentId: agent.id }, agent.name);
    }
  }

  return (
    <div className="relative">
      <Select
        variant="row"
        label={t("ticket.agent")}
        value={assigneeValue(ticket.assignee)}
        options={agentOptions(activeAgents, me.data?.id, t)}
        placeholder={t("common:assignee.none")}
        onChange={pick}
      />
      <ShortcutHint actionId="ticket.assignToMe" />
    </div>
  );
}
