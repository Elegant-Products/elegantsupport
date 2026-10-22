import { useTranslation } from "react-i18next";
import type { Agent, Role } from "../../shared/types";
import { Avatar } from "../components/badges";
import { agentAvatar } from "../lib/agent-avatar";
import { Button } from "../components/button";
import { Modal } from "../components/modal";

interface RoleInUseDialogProps {
  role: Role;
  /** The people who have the role. */
  members: Agent[];
  onClose: () => void;
}

/** A role somebody has can't go to Trash until they're given another role. This says who has it. */
export function RoleInUseDialog({ role, members, onClose }: RoleInUseDialogProps) {
  const { t } = useTranslation("cloud");

  return (
    <Modal
      open
      onClose={onClose}
      title={t("customRoles.inUseTitle", { name: role.name })}
      description={t("customRoles.inUseBody", { count: members.length })}
      footer={<Button onClick={onClose}>{t("common:actions.close")}</Button>}
    >
      <ul aria-label={t("customRoles.membersLabel", { name: role.name })} className="flex flex-col gap-2">
        {members.map((agent) => (
          <li key={agent.id} className="flex items-center gap-3">
            <Avatar {...agentAvatar(agent)} size={28} />
            <span className="font-medium text-ink">{agent.name}</span>
          </li>
        ))}
      </ul>
    </Modal>
  );
}
