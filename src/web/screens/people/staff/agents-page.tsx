import { useState } from "react";
import { useTranslation } from "react-i18next";
import { SearchX, UserPlus, Users } from "lucide-react";
import type { Agent, Id, Role, Team } from "../../../../shared/types";
import { useAgents, useCurrentAgent, useRoles, useTeams } from "../../../api/queries";
import { Badge } from "../../../components/badges";
import { Button } from "../../../components/button";
import { TextInput } from "../../../components/fields";
import { EmptyCard, LoadingCard } from "../../../components/layout";
import { SectionPage } from "../../../components/section-layout";
import { InlineMessage, SectionError } from "../../../components/states";
import { Table, TableBody, TableHeader, Th } from "../../../components/table";
import { useOpenOnNewParam } from "../../../lib/use-open-on-new-param";
import { useTrashActions } from "../../../trash/use-trash-actions";
import { AgentRow } from "./agent-row";
import { InviteAgentModal } from "./agent-invite-modal";
import { useCan } from "../../../lib/permissions";

/** People → Staff → Agents: everyone who works in this workspace, their role, teams and how they're doing. */
export function AgentsPage() {
  const { t } = useTranslation("people");
  const agents = useAgents();
  const teams = useTeams();
  const roles = useRoles();
  const currentAgent = useCurrentAgent();
  const [searchText, setSearchText] = useState("");
  const [inviteOpen, setInviteOpen] = useState(false);
  const trash = useTrashActions();
  const canManageTeam = useCan("manageTeam");
  useOpenOnNewParam(() => setInviteOpen(true));

  const isPending = agents.isPending || teams.isPending || roles.isPending || currentAgent.isPending;
  const hasError = agents.isError || teams.isError || roles.isError || currentAgent.isError;
  const isRetrying = agents.isFetching || teams.isFetching || roles.isFetching || currentAgent.isFetching;

  function retry() {
    void agents.refetch();
    void teams.refetch();
    void roles.refetch();
    void currentAgent.refetch();
  }

  function openInvite() {
    setInviteOpen(true);
  }

  function moveToTrash(agent: Agent) {
    void trash.moveToTrash({ kind: "agent", id: agent.id, name: agent.name });
  }

  function renderList() {
    if (hasError) {
      return <SectionError what={t("agents.what")} onRetry={retry} retrying={isRetrying} />;
    }
    if (isPending || !agents.data || !teams.data || !roles.data || !currentAgent.data) {
      return <LoadingCard rows={4} />;
    }
    return (
      <AgentList
        agents={agents.data}
        teams={teams.data}
        roles={roles.data}
        currentAgentId={currentAgent.data.id}
        search={searchText.trim()}
        onInvite={canManageTeam ? openInvite : null}
        onClearSearch={() => setSearchText("")}
        onTrash={moveToTrash}
      />
    );
  }

  const addButton = canManageTeam ? (
    <Button variant="primary" icon={<UserPlus className="size-4" aria-hidden="true" />} onClick={openInvite}>
      {t("agents.add")}
    </Button>
  ) : null;

  return (
    <SectionPage title={t("agents.title")} description={t("agents.description")} actions={addButton}>
      <div className="flex flex-wrap items-center gap-3">
        <form role="search" onSubmit={(event) => event.preventDefault()} className="w-full max-w-sm">
          <TextInput
            search
            value={searchText}
            onChange={(event) => setSearchText(event.target.value)}
            placeholder={t("agents.searchPlaceholder")}
            aria-label={t("agents.searchLabel")}
          />
        </form>
        {agents.data ? <Badge>{t("peopleCount", { count: agents.data.length })}</Badge> : null}
      </div>
      {trash.error ? <InlineMessage tone="error">{trash.error}</InlineMessage> : null}
      {renderList()}
      {inviteOpen && roles.data ? <InviteAgentModal roles={roles.data} onClose={() => setInviteOpen(false)} /> : null}
    </SectionPage>
  );
}

function matchesSearch(agent: Agent, search: string): boolean {
  const haystack = `${agent.name} ${agent.email}`.toLowerCase();
  return haystack.includes(search.toLowerCase());
}

function teamNamesById(teams: Team[]): Map<Id, string> {
  const names = new Map<Id, string>();
  for (const team of teams) {
    names.set(team.id, team.name);
  }
  return names;
}

interface AgentListProps {
  agents: Agent[];
  teams: Team[];
  roles: Role[];
  currentAgentId: Id;
  search: string;
  /** Null when the agent's role can't invite. */
  onInvite: (() => void) | null;
  onClearSearch: () => void;
  onTrash: (agent: Agent) => void;
}

function AgentList({ agents, teams, roles, currentAgentId, search, onInvite, onClearSearch, onTrash }: AgentListProps) {
  const { t } = useTranslation("people");

  if (agents.length === 0) {
    return (
      <EmptyCard
        icon={<Users className="size-5" aria-hidden="true" />}
        title={t("agents.empty.title")}
        body={t("agents.empty.body")}
        action={
          onInvite ? (
            <Button variant="primary" onClick={onInvite}>
              {t("agents.empty.action")}
            </Button>
          ) : undefined
        }
      />
    );
  }

  const matchingAgents = agents.filter((agent) => matchesSearch(agent, search));
  if (matchingAgents.length === 0) {
    return (
      <EmptyCard
        icon={<SearchX className="size-5" aria-hidden="true" />}
        title={t("agents.emptySearch.title", { search })}
        body={t("agents.emptySearch.body")}
        action={<Button onClick={onClearSearch}>{t("agents.emptySearch.action")}</Button>}
      />
    );
  }

  const teamNames = teamNamesById(teams);
  return (
    <Table caption={t("agents.tableLabel")}>
      <TableHeader>
        <Th>{t("agents.columns.agent")}</Th>
        <Th>{t("agents.columns.status")}</Th>
        <Th>{t("agents.columns.role")}</Th>
        <Th>{t("agents.columns.teams")}</Th>
        <Th align="right">{t("agents.columns.firstResponse")}</Th>
        <Th align="right">{t("agents.columns.chats")}</Th>
        <Th>
          <span className="sr-only">{t("agents.columns.actions")}</span>
        </Th>
      </TableHeader>
      <TableBody>
        {matchingAgents.map((agent) => (
          <AgentRow key={agent.id} agent={agent} isYou={agent.id === currentAgentId} roles={roles} teamNames={teamNames} onTrash={onTrash} />
        ))}
      </TableBody>
    </Table>
  );
}
