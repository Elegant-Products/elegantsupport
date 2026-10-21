import { useTranslation } from "react-i18next";
import type { Team } from "../../../../shared/types";
import { useDeleteTeam } from "../../../api/queries";
import { ConfirmDialog } from "../../../components/modal";
import { useToast } from "../../../components/toast";
import { errorMessage } from "../../../lib/validation";

export function DeleteTeamDialog({ team, onClose }: { team: Team; onClose: () => void }) {
  const { t } = useTranslation("people");
  const { showToast } = useToast();
  const deleteTeam = useDeleteTeam();

  function confirm() {
    deleteTeam.mutate(team.id, {
      onSuccess: () => {
        showToast(t("teams.deleted", { name: team.name }));
        onClose();
      },
    });
  }

  return (
    <ConfirmDialog
      open
      onClose={onClose}
      onConfirm={confirm}
      title={t("teams.deleteTitle", { name: team.name })}
      body={t("teams.deleteBody", { name: team.name })}
      confirmLabel={t("teams.deleteConfirm")}
      danger
      loading={deleteTeam.isPending}
      error={deleteTeam.isError ? errorMessage(deleteTeam.error, t("common:states.saveFailed")) : null}
    />
  );
}
