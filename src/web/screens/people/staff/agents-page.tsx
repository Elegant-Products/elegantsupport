import { useState } from "react";
import { useOpenOnNewParam } from "../../lib/use-open-on-new-param";
import { useTranslation } from "react-i18next";
import { Trash2, UserPlus, Users } from "lucide-react";
import type { Agent, AgentRole } from "../../../shared/types";
import { useAgents, useCurrentAgent, useUpdateAgentRole } from "../../api/queries";
import { Avatar, Badge } from "../../components/badges";
import { Button, IconButton } from "../../components/button";
import { Select, type SelectOption } from "../../components/select";
import { SectionError } from "../../components/states";
import { EmptyCard, LoadingCard } from "../../components/layout";
import { Table, TableBody, TableHeader, TableRow, Td, Th } from "../../components/table";
import { useToast } from "../../components/toast";
import { errorMessage } from "../../lib/validation";
import { SettingsPage } from "./settings-parts";
import { InviteTeammateModal } from "./team-invite-modal";
import { RemoveTeammateDialog } from "./team-remove-dialog";

export function TeamSettings() {
  const { t } = useTranslation("settings");
  const agents = useAgents();
  const currentAgent = useCurrentAgent();
  const [inviteOpen, setInviteOpen] = useState(false);
  useOpenOnNewParam(() => setInviteOpen(true));
  const [agentToRemove, setAgentToRemove] = useState<Agent | null>(null);

  const isPending = agents.isPending || currentAgent.isPending;
  const hasError = agents.isError || currentAgent.isError;

  function retry() {
    void agents.refetch();
    void currentAgent.refetch();
  }

  const inviteButton = (
    <Button variant="primary" icon={<UserPlus className="size-4" aria-hidden="true" />} onClick={() => setInviteOpen(true)}>
      {t("team.invite")}
    </Button>
  );

  return (
    <SettingsPage title={t("nav.team")} description={t("team.description")} actions={inviteButton}>
      {isPending && !hasError ? <LoadingCard rows={4} /> : null}
      {hasError ? <SectionError what={t("team.what")} onRetry={retry} retrying={agents.isFetching || currentAgent.isFetching} /> : null}
      {agents.data?.length === 0 ? (
        <EmptyCard
          icon={<Users className="size-5" aria-hidden="true" />}
          title={t("team.empty.title")}
          body={t("team.empty.body")}
          action={
            <Button variant="primary" onClick={() => setInviteOpen(true)}>
              {t("team.empty.action")}
            </Button>
          }
        />
      ) : null}
      {agents.data && currentAgent.data && agents.data.length > 0 ? (
        <TeamTable agents={agents.data} currentAgentId={currentAgent.data.id} onRemove={setAgentToRemove} />
      ) : null}
      {inviteOpen ? <InviteTeammateModal onClose={() => setInviteOpen(false)} /> : null}
      {agentToRemove ? <RemoveTeammateDialog agent={agentToRemove} onClose={() => setAgentToRemove(null)} /> : null}
    </SettingsPage>
  );
}

function TeamTable({ agents, currentAgentId, onRemove }: { agents: Agent[]; currentAgentId: string; onRemove: (agent: Agent) => void }) {
  const { t } = useTranslation("settings");
  return (
    <Table caption={t("nav.team")}>
      <TableHeader>
        <Th>{t("team.teammate")}</Th>
        <Th>{t("team.role")}</Th>
        <Th>
          <span className="sr-only">{t("team.actions")}</span>
        </Th>
      </TableHeader>
      <TableBody>
        {agents.map((agent) => (
          <TeamRow key={agent.id} agent={agent} isYou={agent.id === currentAgentId} onRemove={onRemove} />
        ))}
      </TableBody>
    </Table>
  );
}

function TeamRow({ agent, isYou, onRemove }: { agent: Agent; isYou: boolean; onRemove: (agent: Agent) => void }) {
  const { t } = useTranslation("settings");
  const { showToast } = useToast();
  const updateRole = useUpdateAgentRole();
  const isOwner = agent.role === "owner";
  const canChangeRole = !isOwner && !isYou;
  const displayName = isYou ? t("common:assignee.you", { name: agent.name }) : agent.name;

  // While the change is saving, show the role that was picked.
  const roleBeingSaved = updateRole.isPending ? updateRole.variables.role : agent.role;
  const roleError = updateRole.isError ? errorMessage(updateRole.error, t("common:states.saveFailed")) : null;

  function changeRole(role: AgentRole) {
    updateRole.mutate({ agentId: agent.id, role }, { onSuccess: () => showToast(t("team.roleUpdated", { name: agent.name })) });
  }

  function roleOptionsFor(role: AgentRole): SelectOption[] {
    if (role === "owner") {
      return [{ value: "owner", label: t("team.roles.owner") }];
    }
    return [
      { value: "admin", label: t("team.roles.admin") },
      { value: "agent", label: t("team.roles.agent") },
    ];
  }

  return (
    <TableRow>
      <Td>
        <div className="flex items-center gap-3">
          <Avatar name={agent.name} size={32} />
          <div className="flex min-w-0 flex-col">
            <div className="flex items-center gap-2">
              <span className="font-medium text-ink">{displayName}</span>
              {agent.status === "invited" ? <Badge tone="warn">{t("team.invited")}</Badge> : null}
            </div>
            <span className="text-[13px] text-muted">{agent.email}</span>
          </div>
        </div>
      </Td>
      <Td>
        <Select
          compact
          aria-label={t("team.roleFor", { name: agent.name })}
          options={roleOptionsFor(agent.role)}
          value={roleBeingSaved}
          disabled={!canChangeRole || updateRole.isPending}
          error={roleError}
          fieldClassName="w-36"
          onChange={(value) => changeRole(value as AgentRole)}
        />
      </Td>
      <Td>
        {canChangeRole ? (
          <div className="flex justify-end">
            <IconButton label={t("team.remove", { name: agent.name })} onClick={() => onRemove(agent)}>
              <Trash2 className="size-4" aria-hidden="true" />
            </IconButton>
          </div>
        ) : null}
      </Td>
    </TableRow>
  );
}
