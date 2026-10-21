import { useTranslation } from "react-i18next";
import { Trash2 } from "lucide-react";
import type { Agent, AgentRole, Id } from "../../../../shared/types";
import { useUpdateAgentRole } from "../../../api/queries";
import { Badge } from "../../../components/badges";
import { IconButton } from "../../../components/button";
import { PresenceAvatar } from "../../../components/presence";
import { Select, type SelectOption } from "../../../components/select";
import { TableRow, Td } from "../../../components/table";
import { useToast } from "../../../components/toast";
import { formatDuration, formatNumber } from "../../../lib/format";
import { errorMessage } from "../../../lib/validation";
import { assignableRoleOptions } from "./roles";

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

  return (
    <TableRow>
      <Td>
        <AgentIdentity agent={agent} isYou={isYou} />
      </Td>
      <Td>
        <AgentStatusBadge status={agent.status} />
      </Td>
      <Td>
        <RoleSelect agent={agent} canChange={canChange} />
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

function RoleSelect({ agent, canChange }: { agent: Agent; canChange: boolean }) {
  const { t } = useTranslation("people");
  const { showToast } = useToast();
  const updateRole = useUpdateAgentRole();

  // While the change is saving, show the role that was picked.
  const roleBeingSaved = updateRole.isPending ? updateRole.variables.role : agent.role;
  const roleError = updateRole.isError ? errorMessage(updateRole.error, t("common:states.saveFailed")) : null;

  function changeRole(role: AgentRole) {
    updateRole.mutate({ agentId: agent.id, role }, { onSuccess: () => showToast(t("agents.roleUpdated", { name: agent.name })) });
  }

  function roleOptions(): SelectOption<AgentRole>[] {
    if (agent.role === "owner") {
      return [{ value: "owner", label: t("roleNames.owner") }];
    }
    return assignableRoleOptions(t);
  }

  return (
    <Select
      compact
      aria-label={t("agents.roleFor", { name: agent.name })}
      options={roleOptions()}
      value={roleBeingSaved}
      disabled={!canChange || updateRole.isPending}
      error={roleError}
      fieldClassName="w-32"
      onChange={changeRole}
    />
  );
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
