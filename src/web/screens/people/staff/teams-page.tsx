import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Plus, UsersRound } from "lucide-react";
import type { Agent, Team } from "../../../../shared/types";
import { useAgents, useTeams } from "../../../api/queries";
import { Button } from "../../../components/button";
import { EmptyCard, LoadingCard } from "../../../components/layout";
import { SectionPage } from "../../../components/section-layout";
import { SectionError } from "../../../components/states";
import { useOpenOnNewParam } from "../../../lib/use-open-on-new-param";
import { TeamCard } from "./team-card";
import { DeleteTeamDialog } from "./team-delete-dialog";
import { TeamModal } from "./team-modal";

/** People → Staff → Teams: groups of agents that tickets and chats are routed to. */
export function TeamsPage() {
  const { t } = useTranslation("people");
  const teams = useTeams();
  const agents = useAgents();
  const [modalOpen, setModalOpen] = useState(false);
  const [teamToEdit, setTeamToEdit] = useState<Team | null>(null);
  const [teamToDelete, setTeamToDelete] = useState<Team | null>(null);

  function openNewTeam() {
    setTeamToEdit(null);
    setModalOpen(true);
  }

  useOpenOnNewParam(openNewTeam);

  function openEditTeam(team: Team) {
    setTeamToEdit(team);
    setModalOpen(true);
  }

  function retry() {
    void teams.refetch();
    void agents.refetch();
  }

  function renderTeams() {
    if (teams.isError || agents.isError) {
      return <SectionError what={t("teams.what")} onRetry={retry} retrying={teams.isFetching || agents.isFetching} />;
    }
    if (!teams.data || !agents.data) {
      return <LoadingCard rows={4} />;
    }
    if (teams.data.length === 0) {
      return (
        <EmptyCard
          icon={<UsersRound className="size-5" aria-hidden="true" />}
          title={t("teams.empty.title")}
          body={t("teams.empty.body")}
          action={
            <Button variant="primary" onClick={openNewTeam}>
              {t("teams.empty.action")}
            </Button>
          }
        />
      );
    }
    return <TeamGrid teams={teams.data} agents={agents.data} onEdit={openEditTeam} onDelete={setTeamToDelete} />;
  }

  const newTeamButton = (
    <Button variant="primary" icon={<Plus className="size-4" aria-hidden="true" />} onClick={openNewTeam}>
      {t("teams.new")}
    </Button>
  );

  return (
    <SectionPage title={t("teams.title")} description={t("teams.description")} actions={newTeamButton}>
      {renderTeams()}
      {modalOpen ? <TeamModal team={teamToEdit} onClose={() => setModalOpen(false)} /> : null}
      {teamToDelete ? <DeleteTeamDialog team={teamToDelete} onClose={() => setTeamToDelete(null)} /> : null}
    </SectionPage>
  );
}

interface TeamGridProps {
  teams: Team[];
  agents: Agent[];
  onEdit: (team: Team) => void;
  onDelete: (team: Team) => void;
}

function TeamGrid({ teams, agents, onEdit, onDelete }: TeamGridProps) {
  return (
    <div className="grid gap-4 md:grid-cols-2">
      {teams.map((team) => (
        <TeamCard key={team.id} team={team} agents={agents} onEdit={() => onEdit(team)} onDelete={() => onDelete(team)} />
      ))}
    </div>
  );
}
