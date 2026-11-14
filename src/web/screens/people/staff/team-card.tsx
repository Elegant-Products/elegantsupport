import { useTranslation } from "react-i18next";
import { Pencil, Trash2 } from "lucide-react";
import type { Agent, Team } from "../../../../shared/types";
import { Avatar } from "../../../components/badges";
import { agentAvatar } from "../../../lib/agent-avatar";
import { IconButton } from "../../../components/button";
import { Panel } from "../../../components/layout";
import { useCan } from "../../../lib/permissions";

/** Avatars shown before the rest are summed up by the member count. */
const AVATARS_SHOWN = 6;

function membersOf(team: Team, agents: Agent[]): Agent[] {
  const members: Agent[] = [];
  for (const agent of agents) {
    if (team.memberIds.includes(agent.id)) {
      members.push(agent);
    }
  }
  return members;
}

interface TeamCardProps {
  team: Team;
  agents: Agent[];
  onEdit: () => void;
  onTrash: () => void;
}

/** A team's name, description and members, with Edit and Move to trash for a role with Manage team. */
export function TeamCard({ team, agents, onEdit, onTrash }: TeamCardProps) {
  const { t } = useTranslation("people");
  const members = membersOf(team, agents);
  const canManageTeam = useCan("manageTeam");

  const actions = canManageTeam ? (
    <>
      <IconButton label={t("teams.edit", { name: team.name })} onClick={onEdit}>
        <Pencil className="size-4" aria-hidden="true" />
      </IconButton>
      <IconButton label={t("trash:actions.moveNamed", { name: team.name })} onClick={onTrash}>
        <Trash2 className="size-4" aria-hidden="true" />
      </IconButton>
    </>
  ) : null;

  return (
    <Panel title={team.name} description={team.description} actions={actions}>
      <TeamMembers teamName={team.name} members={members} />
    </Panel>
  );
}

function TeamMembers({ teamName, members }: { teamName: string; members: Agent[] }) {
  const { t } = useTranslation("people");

  if (members.length === 0) {
    return <p className="text-[13px] text-muted">{t("teams.noMembers")}</p>;
  }

  const shownMembers = members.slice(0, AVATARS_SHOWN);
  const memberNames = members.map((member) => member.name).join(", ");
  return (
    <div className="flex flex-wrap items-center gap-3">
      <div className="flex items-center gap-1" title={memberNames}>
        {shownMembers.map((member) => (
          <Avatar key={member.id} {...agentAvatar(member)} size={28} />
        ))}
      </div>
      <span className="text-[13px] text-muted">{t("teams.memberCount", { count: members.length })}</span>
      <p className="sr-only">
        {t("teams.membersOf", { name: teamName })}: {memberNames}
      </p>
    </div>
  );
}
