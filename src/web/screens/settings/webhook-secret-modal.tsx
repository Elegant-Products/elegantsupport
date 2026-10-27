import { useTranslation } from "react-i18next";
import { Button } from "../../components/button";
import { Callout } from "../../components/callout";
import { CopyField } from "../../components/layout";
import { Modal } from "../../components/modal";

/** Shows a signing secret the one time it can be seen: after adding an endpoint, or after rolling its secret. */
export function WebhookSecretModal({ title, secret, onClose }: { title: string; secret: string; onClose: () => void }) {
  const { t } = useTranslation("webhooks");
  return (
    <Modal
      open
      onClose={onClose}
      dismissible={false}
      title={title}
      footer={
        <Button variant="primary" onClick={onClose}>
          {t("secretModal.done")}
        </Button>
      }
    >
      <div className="flex flex-col gap-4">
        <Callout tone="warn">{t("secretModal.warning")}</Callout>
        <CopyField label={t("secretModal.secret")} value={secret} />
      </div>
    </Modal>
  );
}
