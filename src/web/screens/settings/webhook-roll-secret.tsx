import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { WebhookEndpoint } from "../../../shared/types";
import { useRollWebhookSecret } from "../../api/queries";
import { ConfirmDialog } from "../../components/modal";
import { errorMessage } from "../../lib/validation";
import { WebhookSecretModal } from "./webhook-secret-modal";

/** Asks first, because the old secret stops working at once; then shows the new secret, once. */
export function RollSecretDialog({ endpoint, onClose }: { endpoint: WebhookEndpoint; onClose: () => void }) {
  const { t } = useTranslation("webhooks");
  const rollSecret = useRollWebhookSecret();
  const [secret, setSecret] = useState<string | null>(null);

  if (secret) {
    return <WebhookSecretModal title={t("secretModal.rolledTitle")} secret={secret} onClose={onClose} />;
  }

  function confirm() {
    rollSecret.mutate(endpoint.id, { onSuccess: (result) => setSecret(result.secret) });
  }

  return (
    <ConfirmDialog
      open
      onClose={onClose}
      onConfirm={confirm}
      title={t("roll.title")}
      body={t("roll.body")}
      confirmLabel={t("roll.confirm")}
      danger
      loading={rollSecret.isPending}
      error={errorMessage(rollSecret.error, t("common:states.saveFailed"))}
    />
  );
}
