import { useTranslation } from "react-i18next";
import type { Agent } from "../../shared/types";
import { useAgents } from "../api/queries";
import { Avatar } from "../components/badges";
import { Button } from "../components/button";
import { ConfirmDialog, Modal } from "../components/modal";
import { SectionError, SkeletonRows } from "../components/states";
import { useToast } from "../components/toast";
import { errorMessage } from "../lib/validation";
import type { CustomRole, CustomRoleAssignment } from "./api";
import { useCustomRoleAssignments, useDeleteCustomRole } from "./queries";

/** A role nobody has can be deleted. A role somebody has can't, until they're given another role. */
export function DeleteCustomRoleDialog({ role, onClose }: { role: CustomRole; onClose: () => void }) {
  if (role.memberCount > 0) {
    return <RoleInUseDialog role={role} onClose={onClose} />;
  }
  return <ConfirmDeleteRoleDialog role={role} onClose={onClose} />;
}

function ConfirmDeleteRoleDialog({ role, onClose }: { role: CustomRole; onClose: () => void }) {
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
      error={deleteCustomRole.isError ? errorMessage(deleteCustomRole.error, t("common:states.saveFailed")) : null}
    />
  );
}

function RoleInUseDialog({ role, onClose }: { role: CustomRole; onClose: () => void }) {
  const { t } = useTranslation("cloud");

  return (
    <Modal
      open
      onClose={onClose}
      title={t("customRoles.inUseTitle", { name: role.name })}
      description={t("customRoles.inUseBody", { count: role.memberCount })}
      footer={<Button onClick={onClose}>{t("common:actions.close")}</Button>}
    >
      <RoleMembers role={role} />
    </Modal>
  );
}

function RoleMembers({ role }: { role: CustomRole }) {
  const { t } = useTranslation("cloud");
  const agents = useAgents();
  const assignments = useCustomRoleAssignments();

  function retry() {
    void agents.refetch();
    void assignments.refetch();
  }

  if (agents.isError || assignments.isError) {
    return <SectionError what={t("customRoles.membersWhat")} onRetry={retry} retrying={agents.isFetching || assignments.isFetching} />;
  }
  if (!agents.data || !assignments.data) {
    return <SkeletonRows rows={role.memberCount} />;
  }
  return (
    <ul aria-label={t("customRoles.membersLabel", { name: role.name })} className="flex flex-col gap-2">
      {membersWithRole(role, agents.data, assignments.data).map((agent) => (
        <li key={agent.id} className="flex items-center gap-3">
          <Avatar name={agent.name} size={28} />
          <span className="font-medium text-ink">{agent.name}</span>
        </li>
      ))}
    </ul>
  );
}

function membersWithRole(role: CustomRole, agents: Agent[], assignments: CustomRoleAssignment[]): Agent[] {
  const members: Agent[] = [];
  for (const agent of agents) {
    const hasRole = assignments.some((assignment) => assignment.agentId === agent.id && assignment.roleId === role.id);
    if (hasRole) {
      members.push(agent);
    }
  }
  return members;
}
