import { useTranslation } from "react-i18next";
import { Info } from "lucide-react";
import type { Ticket } from "../../../shared/types";
import { useAgents, useCurrentAgent } from "../../api/queries";
import { PropertyList } from "../../components/property-list";
import { SidebarCard } from "../../components/sidebar-card";
import { Select } from "../../components/select";
import { errorMessage } from "../../lib/validation";
import { InlineMessage } from "../../components/states";
import { agentOptions, assigneeFromValue, assigneeValue, priorityOptions, statusOptions } from "./ticket-options";
import { ShortcutHint } from "../../shortcuts/shortcut-hint";
import { TicketTagsRow } from "./ticket-tags-row";
import { TicketRatingRow } from "./rating-event";
import { useTicketChanges } from "./use-ticket-changes";

/**
 * The Overview card: the ticket's Status, Priority, Agent and Tags, one row
 * each, and the customer's rating once they give one. It tops the conversation sidebar; narrower screens open it from the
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
        <TicketRatingRow ticket={ticket} />
      </PropertyList>
      {changes.error ? (
        <div className="px-2.5 pb-2">
          <InlineMessage tone="error">{errorMessage(changes.error, t("ticket.updateFailed"))}</InlineMessage>
        </div>
      ) : null}
    </SidebarCard>
  );
}

type TicketChanges = ReturnType<typeof useTicketChanges>;

/** Who the ticket is assigned to: an active agent, the AI teammate, or nobody. Shift+M (assign to me) shows its key here. */
function AgentRow({ ticket, changes }: { ticket: Ticket; changes: TicketChanges }) {
  const { t } = useTranslation("inbox");
  const agents = useAgents();
  const me = useCurrentAgent();
  const activeAgents = agents.data?.filter((agent) => agent.status === "active") ?? [];

  function pick(value: string) {
    const choice = assigneeFromValue(value, activeAgents, t);
    if (!choice) {
      return;
    }
    if (choice.assignee.kind === "none") {
      changes.unassign();
      return;
    }
    changes.assign(choice.assignee, choice.name);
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
