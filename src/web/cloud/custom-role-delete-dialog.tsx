import { useTranslation } from "react-i18next";
import { ConfirmDialog } from "../components/modal";
import { useToast } from "../components/toast";
import { errorMessage } from "../lib/validation";
import type { CustomRole } from "./api";
import { useDeleteCustomRole } from "./queries";

export function DeleteCustomRoleDialog({ role, onClose }: { role: CustomRole; onClose: () => void }) {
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
