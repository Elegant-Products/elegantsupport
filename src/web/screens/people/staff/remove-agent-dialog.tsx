import { useTranslation } from "react-i18next";
import type { Agent } from "../../../shared/types";
import { useRemoveAgent } from "../../api/queries";
import { ConfirmDialog } from "../../components/modal";
import { useToast } from "../../components/toast";
import { errorMessage } from "../../lib/validation";

export function RemoveTeammateDialog({ agent, onClose }: { agent: Agent; onClose: () => void }) {
  const { t } = useTranslation("settings");
  const { showToast } = useToast();
  const removeAgent = useRemoveAgent();

  function confirm() {
    removeAgent.mutate(agent.id, {
      onSuccess: () => {
        showToast(t("team.removed", { name: agent.name }));
        onClose();
      },
    });
  }

  return (
    <ConfirmDialog
      open
      onClose={onClose}
      onConfirm={confirm}
      title={t("team.removeTitle", { name: agent.name })}
      body={t("team.removeBody")}
      confirmLabel={t("team.removeConfirm")}
      danger
      loading={removeAgent.isPending}
      error={removeAgent.isError ? errorMessage(removeAgent.error, t("common:states.saveFailed")) : null}
    />
  );
}
