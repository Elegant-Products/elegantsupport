import type { TFunction } from "i18next";
import { UserMinus } from "lucide-react";
import type { Agent, Assignee, Tag, TicketPriority, TicketStatus } from "../../../shared/types";
import { Avatar, TagDot } from "../../components/badges";
import type { SelectOption } from "../../components/select";
import { agentAvatar } from "../../lib/agent-avatar";
import { cx } from "../../lib/cx";

/**
 * The dropdown options for a ticket's Status, Priority, Agent and Tags. The
 * ticket's Overview card and the New conversation view both build their
 * dropdowns from these, so the two can't drift apart.
 */

const statuses: TicketStatus[] = ["open", "pending", "closed"];
const priorities: TicketPriority[] = ["low", "normal", "high", "urgent"];

const statusDotClasses: Record<TicketStatus, string> = { open: "bg-brand-500", pending: "bg-warn", closed: "bg-line-strong" };
const priorityDotClasses: Record<TicketPriority, string> = { low: "bg-line-strong", normal: "bg-line-strong", high: "bg-warn", urgent: "bg-danger" };

/** The Agent dropdown's values for the two choices that aren't an agent. */
const AI_VALUE = "ai";
const NONE_VALUE = "none";

function Dot({ className }: { className: string }) {
  return <span className={cx("size-2 rounded-full", className)} aria-hidden="true" />;
}

export function statusOptions(t: TFunction): SelectOption<TicketStatus>[] {
  const options: SelectOption<TicketStatus>[] = [];
  for (const status of statuses) {
    options.push({ value: status, label: t(`common:status.${status}`), icon: <Dot className={statusDotClasses[status]} /> });
  }
  return options;
}

export function priorityOptions(t: TFunction): SelectOption<TicketPriority>[] {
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
export function assigneeValue(assignee: Assignee): string {
  if (assignee.kind === "agent") {
    return agentValue(assignee.agentId);
  }
  if (assignee.kind === "ai") {
    return AI_VALUE;
  }
  return NONE_VALUE;
}

/** Who an Agent dropdown value stands for, and the name a toast would give them. Null when the agent isn't in the list. */
export function assigneeFromValue(value: string, agents: Agent[], t: TFunction): { assignee: Assignee; name: string } | null {
  if (value === AI_VALUE) {
    return { assignee: { kind: "ai" }, name: t("common:assignee.ai") };
  }
  if (value === NONE_VALUE) {
    return { assignee: { kind: "none" }, name: t("common:assignee.none") };
  }
  const agent = agents.find((candidate) => agentValue(candidate.id) === value);
  if (!agent) {
    return null;
  }
  return { assignee: { kind: "agent", agentId: agent.id }, name: agent.name };
}

/** Every active agent (the signed-in one marked "(you)"), then the AI teammate, then nobody. */
export function agentOptions(agents: Agent[], myId: string | undefined, t: TFunction): SelectOption[] {
  const options: SelectOption[] = [];
  for (const agent of agents) {
    let label = agent.name;
    if (agent.id === myId) {
      label = t("common:assignee.you", { name: agent.name });
    }
    options.push({ value: agentValue(agent.id), label, icon: <Avatar {...agentAvatar(agent)} size={20} /> });
  }
  options.push({ value: AI_VALUE, label: t("common:assignee.ai"), icon: <Avatar name="AI" ai size={20} /> });
  options.push({ value: NONE_VALUE, label: t("common:assignee.none"), icon: <UserMinus className="size-4" /> });
  return options;
}

export function tagOptions(tags: Tag[]): SelectOption[] {
  const options: SelectOption[] = [];
  for (const tag of tags) {
    options.push({ value: tag.id, label: tag.name, icon: <TagDot color={tag.color} /> });
  }
  return options;
}
