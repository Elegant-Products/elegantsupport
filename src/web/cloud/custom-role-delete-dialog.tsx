import { useTranslation } from "react-i18next";
import type { Agent, Role } from "../../shared/types";
import { Avatar } from "../components/badges";
import { Button } from "../components/button";
import { ConfirmDialog, Modal } from "../components/modal";
import { useToast } from "../components/toast";
import { errorMessage } from "../lib/validation";
import { useDeleteCustomRole } from "./queries";

interface DeleteCustomRoleDialogProps {
  role: Role;
  /** The people who have the role. */
  members: Agent[];
  onClose: () => void;
}

/** A role nobody has can be deleted. A role somebody has can't, until they're given another role. */
export function DeleteCustomRoleDialog({ role, members, onClose }: DeleteCustomRoleDialogProps) {
  if (members.length > 0) {
    return <RoleInUseDialog role={role} members={members} onClose={onClose} />;
  }
  return <ConfirmDeleteRoleDialog role={role} onClose={onClose} />;
}

function ConfirmDeleteRoleDialog({ role, onClose }: { role: Role; onClose: () => void }) {
  const { t } = useTranslation("cloud");
  const { showToast } = useToast();
  const deleteCustomRole = useDeleteCustomRole();

  function confirm() {
    deleteCustomRole.mutate(role.id, {
      onSuccess: () => {
        showToast(t("customRoles.deleted", { name: role.name }));
        onClose();
      },
    });
  }

  return (
    <ConfirmDialog
      open
      onClose={onClose}
      onConfirm={confirm}
      title={t("customRoles.deleteTitle", { name: role.name })}
      body={t("customRoles.deleteBody")}
      confirmLabel={t("customRoles.deleteConfirm")}
      danger
      loading={deleteCustomRole.isPending}
      error={errorMessage(deleteCustomRole.error, t("common:states.saveFailed"))}
    />
  );
}

function RoleInUseDialog({ role, members, onClose }: DeleteCustomRoleDialogProps) {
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
            <Avatar name={agent.name} size={28} />
            <span className="font-medium text-ink">{agent.name}</span>
          </li>
        ))}
      </ul>
    </Modal>
  );
}
