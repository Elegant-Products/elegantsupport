import { useTranslation } from "react-i18next";
import { Trash2 } from "lucide-react";
import type { Agent, Id } from "../../../../shared/types";
import { Badge } from "../../../components/badges";
import { IconButton } from "../../../components/button";
import { PresenceAvatar } from "../../../components/presence";
import { TableRow, Td } from "../../../components/table";
import { formatDuration, formatNumber } from "../../../lib/format";
import { getOverride } from "../../../extensions";
import { RoleSelect } from "./role-select";

interface AgentRowProps {
  agent: Agent;
  isYou: boolean;
  teamNames: Map<Id, string>;
  onRemove: (agent: Agent) => void;
}

/** One agent in the Agents table. Nobody can change or remove the owner, or themselves. */
export function AgentRow({ agent, isYou, teamNames, onRemove }: AgentRowProps) {
  const { t } = useTranslation("people");
  const canChange = agent.role !== "owner" && !isYou;
  // The cloud edition swaps in a role picker that also offers custom roles.
  const AgentRoleSelect = getOverride("people.agentRole", RoleSelect);

  return (
    <TableRow>
      <Td>
        <AgentIdentity agent={agent} isYou={isYou} />
      </Td>
      <Td>
        <AgentStatusBadge status={agent.status} />
      </Td>
      <Td>
        <AgentRoleSelect agent={agent} canChange={canChange} />
      </Td>
      <Td>
        <TeamChips agent={agent} teamNames={teamNames} />
      </Td>
      <Td align="right" numeric nowrap>
        <FirstResponse minutes={agent.stats.avgFirstResponseMinutes} />
      </Td>
      <Td align="right" numeric>
        {formatNumber(agent.stats.chatsHandled)}
      </Td>
      <Td>
        {canChange ? (
          <div className="flex justify-end">
            <IconButton label={t("agents.remove", { name: agent.name })} onClick={() => onRemove(agent)}>
              <Trash2 className="size-4" aria-hidden="true" />
            </IconButton>
          </div>
        ) : null}
      </Td>
    </TableRow>
  );
}

function AgentIdentity({ agent, isYou }: { agent: Agent; isYou: boolean }) {
  const { t } = useTranslation("people");
  const displayName = isYou ? t("common:assignee.you", { name: agent.name }) : agent.name;
  const isOnline = agent.availability === "online";

  return (
    <div className="flex items-center gap-3">
      <PresenceAvatar name={agent.name} online={isOnline} label={t(`common:availability.${agent.availability}`)} />
      <div className="flex min-w-0 flex-col">
        <span className="truncate font-medium text-ink">{displayName}</span>
        <span className="truncate text-[13px] text-muted">{agent.email}</span>
      </div>
    </div>
  );
}

function AgentStatusBadge({ status }: { status: Agent["status"] }) {
  const { t } = useTranslation("people");
  if (status === "invited") {
    return <Badge tone="warn">{t("agents.status.invited")}</Badge>;
  }
  return <Badge tone="success">{t("agents.status.active")}</Badge>;
}

function TeamChips({ agent, teamNames }: { agent: Agent; teamNames: Map<Id, string> }) {
  const { t } = useTranslation("people");
  const names: string[] = [];
  for (const teamId of agent.teamIds) {
    const name = teamNames.get(teamId);
    if (name) {
      names.push(name);
    }
  }

  if (names.length === 0) {
    return <span className="text-muted">{t("agents.noTeam")}</span>;
  }
  return (
    <div className="flex flex-wrap gap-1">
      {names.map((name) => (
        <Badge key={name}>{name}</Badge>
      ))}
    </div>
  );
}

function FirstResponse({ minutes }: { minutes: number | null }) {
  const { t } = useTranslation("people");
  if (minutes === null) {
    return <span className="text-muted">{t("agents.noReplies")}</span>;
  }
  return <>{formatDuration(minutes, t)}</>;
}
