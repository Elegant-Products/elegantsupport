import { useTranslation } from "react-i18next";
import { CircleDot, Flag, Tag as TagIcon, UserPlus } from "lucide-react";
import type { ReactNode } from "react";
import type { Tag, TicketPriority, TicketStatus, TicketSummary } from "../../../shared/types";
import { useAgents, useCurrentAgent } from "../../api/queries";
import { IconButton } from "../../components/button";
import { Menu, MenuItem, MenuLabel } from "../../components/menu";
import { agentOptions, assigneeFromValue, assigneeValue, priorityOptions, statusOptions, tagOptions } from "./ticket-options";
import { useRatingQuestion } from "./rating-question";
import type { useBulkActions } from "./use-bulk-actions";

/**
 * The bulk bar's Assign, Status, Priority and Add tag menus. Their choices
 * come from ticket-options.tsx, like the Overview card's dropdowns. A choice
 * every selected ticket already has shows a tick.
 */

type RunBulk = ReturnType<typeof useBulkActions>["run"];

interface BulkMenuProps {
  selected: TicketSummary[];
  run: RunBulk;
}

function everyTicket(tickets: TicketSummary[], test: (ticket: TicketSummary) => boolean): boolean {
  return tickets.length > 0 && tickets.every(test);
}

function BulkMenu({ label, icon, children }: { label: string; icon: ReactNode; children: ReactNode }) {
  return (
    <Menu
      width={240}
      trigger={(props) => (
        <IconButton {...props} size="small" label={label}>
          {icon}
        </IconButton>
      )}
    >
      {children}
    </Menu>
  );
}

export function AssignMenu({ selected, run }: BulkMenuProps) {
  const { t } = useTranslation("bulk");
  const agents = useAgents();
  const me = useCurrentAgent();
  const activeAgents = agents.data?.filter((agent) => agent.status === "active") ?? [];

  function pick(value: string) {
    const choice = assigneeFromValue(value, activeAgents, t);
    if (!choice) {
      return;
    }
    if (choice.assignee.kind === "none") {
      void run({ kind: "assign", assignee: choice.assignee }, (count) => t("done.unassigned", { count }));
      return;
    }
    void run({ kind: "assign", assignee: choice.assignee }, (count) => t("done.assigned", { count, name: choice.name }));
  }

  let items: ReactNode = <MenuLabel>{t("agentsLoading")}</MenuLabel>;
  if (agents.isError) {
    items = <MenuLabel>{t("agentsFailed")}</MenuLabel>;
  } else if (agents.data) {
    items = agentOptions(activeAgents, me.data?.id, t).map((option) => (
      <MenuItem
        key={option.value}
        icon={option.icon}
        selected={everyTicket(selected, (ticket) => assigneeValue(ticket.assignee) === option.value)}
        onSelect={() => pick(option.value)}
      >
        {option.label}
      </MenuItem>
    ));
  }

  return (
    <BulkMenu label={t("actions.assign")} icon={<UserPlus className="size-4" aria-hidden="true" />}>
      {items}
    </BulkMenu>
  );
}

export function StatusMenu({ selected, run }: BulkMenuProps) {
  const { t } = useTranslation("bulk");
  const askAboutRating = useRatingQuestion();

  /** One question for all of them. Tickets that are closed already don't count. */
  async function close() {
    const closing = selected.filter((ticket) => ticket.status !== "closed");
    let askForRating = false;
    if (closing.length > 0) {
      const answer = await askAboutRating(closing.length);
      if (answer === "keepOpen") {
        return;
      }
      askForRating = answer === "send";
    }
    await run({ kind: "status", status: "closed", askForRating }, (count) => t("done.closed", { count }));
  }

  function pick(status: TicketStatus) {
    if (status === "closed") {
      void close();
      return;
    }
    void run({ kind: "status", status }, (count) => t("done.status", { count, status: t(`common:status.${status}`) }));
  }

  return (
    <BulkMenu label={t("actions.status")} icon={<CircleDot className="size-4" aria-hidden="true" />}>
      {statusOptions(t).map((option) => (
        <MenuItem
          key={option.value}
          icon={option.icon}
          selected={everyTicket(selected, (ticket) => ticket.status === option.value)}
          onSelect={() => pick(option.value)}
        >
          {option.label}
        </MenuItem>
      ))}
    </BulkMenu>
  );
}

export function PriorityMenu({ selected, run }: BulkMenuProps) {
  const { t } = useTranslation("bulk");

  function pick(priority: TicketPriority) {
    void run({ kind: "priority", priority }, (count) => t("done.priority", { count, priority: t(`common:priority.${priority}`) }));
  }

  return (
    <BulkMenu label={t("actions.priority")} icon={<Flag className="size-4" aria-hidden="true" />}>
      {priorityOptions(t).map((option) => (
        <MenuItem
          key={option.value}
          icon={option.icon}
          selected={everyTicket(selected, (ticket) => ticket.priority === option.value)}
          onSelect={() => pick(option.value)}
        >
          {option.label}
        </MenuItem>
      ))}
    </BulkMenu>
  );
}

export function TagMenu({ selected, run, tags }: BulkMenuProps & { tags: Tag[] }) {
  const { t } = useTranslation("bulk");

  function pick(tag: Tag) {
    void run({ kind: "addTag", tagId: tag.id }, (count) => t("done.tagged", { count, name: tag.name }));
  }

  let items: ReactNode = <MenuLabel>{t("noTags")}</MenuLabel>;
  if (tags.length > 0) {
    items = tagOptions(tags).map((option, index) => (
      <MenuItem
        key={option.value}
        icon={option.icon}
        selected={everyTicket(selected, (ticket) => ticket.tagIds.includes(option.value))}
        onSelect={() => pick(tags[index])}
      >
        {option.label}
      </MenuItem>
    ));
  }

  return (
    <BulkMenu label={t("actions.addTag")} icon={<TagIcon className="size-4" aria-hidden="true" />}>
      {items}
    </BulkMenu>
  );
}
