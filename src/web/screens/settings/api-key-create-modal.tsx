import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { useCreateApiKey } from "../../api/queries";
import { Button } from "../../components/button";
import { Callout } from "../../components/callout";
import { TextInput } from "../../components/fields";
import { CopyField } from "../../components/layout";
import { Modal } from "../../components/modal";
import { InlineMessage } from "../../components/states";
import { errorMessage, focusField } from "../../lib/validation";

const NAME_FIELD_ID = "api-key-name";
const FORM_ID = "create-api-key-form";

/** Step one names the key. Step two shows the full secret, once. */
export function CreateApiKeyModal({ onClose }: { onClose: () => void }) {
  const [secret, setSecret] = useState<string | null>(null);

  if (secret) {
    return <ApiKeyCreatedModal secret={secret} onClose={onClose} />;
  }
  return <ApiKeyNameModal onCreated={setSecret} onClose={onClose} />;
}

function ApiKeyNameModal({ onCreated, onClose }: { onCreated: (secret: string) => void; onClose: () => void }) {
  const { t } = useTranslation("settings");
  const createApiKey = useCreateApiKey();
  const [name, setName] = useState("");
  const [nameError, setNameError] = useState<string | undefined>(undefined);

  function findNameError(value: string): string | undefined {
    if (value.trim() === "") {
      return t("api.keys.modal.nameRequired");
    }
    return undefined;
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    const error = findNameError(name);
    setNameError(error);
    if (error) {
      focusField(NAME_FIELD_ID);
      return;
    }
    createApiKey.mutate(name.trim(), { onSuccess: (result) => onCreated(result.secret) });
  }

  const submitError = createApiKey.isError ? errorMessage(createApiKey.error, t("common:states.saveFailed")) : null;

  return (
    <Modal
      open
      onClose={onClose}
      title={t("api.keys.modal.title")}
      description={t("api.keys.modal.description")}
      footer={
        <>
          <Button onClick={onClose}>{t("common:actions.cancel")}</Button>
          <Button type="submit" form={FORM_ID} variant="primary" loading={createApiKey.isPending}>
            {t("api.keys.modal.submit")}
          </Button>
        </>
      }
    >
      <form id={FORM_ID} noValidate onSubmit={submit} className="flex flex-col gap-4">
        <TextInput
          id={NAME_FIELD_ID}
          label={t("api.keys.modal.name")}
          placeholder={t("api.keys.modal.namePlaceholder")}
          required
          value={name}
          error={nameError}
          onChange={(event) => {
            setName(event.target.value);
            setNameError(undefined);
          }}
          onBlur={() => setNameError(findNameError(name))}
        />
        {submitError ? <InlineMessage tone="error">{submitError}</InlineMessage> : null}
      </form>
    </Modal>
  );
}

function ApiKeyCreatedModal({ secret, onClose }: { secret: string; onClose: () => void }) {
  const { t } = useTranslation("settings");
  return (
    <Modal
      open
      onClose={onClose}
      title={t("api.keys.modal.doneTitle")}
      footer={
        <Button variant="primary" onClick={onClose}>
          {t("api.keys.modal.done")}
        </Button>
      }
    >
      <div className="flex flex-col gap-4">
        <Callout tone="warn">{t("api.keys.modal.warning")}</Callout>
        <CopyField label={t("api.keys.modal.secret")} value={secret} />
      </div>
    </Modal>
  );
}
