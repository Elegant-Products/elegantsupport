import { useTranslation } from "react-i18next";
import type { Agent } from "../../../../shared/types";
import { useRemoveAgent } from "../../../api/queries";
import { ConfirmDialog } from "../../../components/modal";
import { useToast } from "../../../components/toast";
import { errorMessage } from "../../../lib/validation";

export function RemoveAgentDialog({ agent, onClose }: { agent: Agent; onClose: () => void }) {
  const { t } = useTranslation("people");
  const { showToast } = useToast();
  const removeAgent = useRemoveAgent();

  function confirm() {
    removeAgent.mutate(agent.id, {
      onSuccess: () => {
        showToast(t("agents.removed", { name: agent.name }));
        onClose();
      },
    });
  }

  return (
    <ConfirmDialog
      open
      onClose={onClose}
      onConfirm={confirm}
      title={t("agents.removeTitle", { name: agent.name })}
      body={t("agents.removeBody")}
      confirmLabel={t("agents.removeConfirm")}
      danger
      loading={removeAgent.isPending}
      error={removeAgent.isError ? errorMessage(removeAgent.error, t("common:states.saveFailed")) : null}
    />
  );
}
