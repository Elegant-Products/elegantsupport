import { useTranslation } from "react-i18next";
import { Trash2 } from "lucide-react";
import type { Agent, Id, Role } from "../../../../shared/types";
import { Badge } from "../../../components/badges";
import { IconButton } from "../../../components/button";
import { PresenceAvatar } from "../../../components/presence";
import { TableRow, Td } from "../../../components/table";
import { agentAvatar } from "../../../lib/agent-avatar";
import { formatDuration, formatNumber } from "../../../lib/format";
import { RoleSelect } from "./role-select";
import { OWNER_ROLE_ID } from "../../../../shared/roles";
import { useCan } from "../../../lib/permissions";

interface AgentRowProps {
  agent: Agent;
  isYou: boolean;
  roles: Role[];
  teamNames: Map<Id, string>;
  onTrash: (agent: Agent) => void;
}

/** One agent in the Agents table. Nobody can change the owner or themselves, or move them to Trash, and only a role with Manage team can change anyone. */
export function AgentRow({ agent, isYou, roles, teamNames, onTrash }: AgentRowProps) {
  const { t } = useTranslation("people");
  const canManageTeam = useCan("manageTeam");
  const canChange = canManageTeam && agent.roleId !== OWNER_ROLE_ID && !isYou;

  return (
    <TableRow>
      <Td>
        <AgentIdentity agent={agent} isYou={isYou} />
      </Td>
      <Td>
        <AgentStatusBadge status={agent.status} />
      </Td>
      <Td>
        <RoleSelect agent={agent} roles={roles} canChange={canChange} />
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
            <IconButton label={t("trash:actions.moveNamed", { name: agent.name })} onClick={() => onTrash(agent)}>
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
  const presence = { online: agent.availability === "online", label: t(`common:availability.${agent.availability}`) };

  return (
    <div className="flex items-center gap-3">
      <PresenceAvatar {...agentAvatar(agent)} presence={presence} />
      <div className="flex min-w-0 flex-col">
        <span className="truncate font-medium text-ink">{displayName}</span>
        {agent.jobTitle !== "" ? <span className="truncate text-[13px] text-text">{agent.jobTitle}</span> : null}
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
