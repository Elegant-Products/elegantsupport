import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../components/button";
import { TextInput } from "../components/fields";
import { Modal } from "../components/modal";
import { InlineMessage } from "../components/states";
import { useToast } from "../components/toast";
import { focusFirstError, hasErrors } from "../lib/validation";
import type { ImportCredentials } from "./api";
import type { SourceConfig } from "./import-sources";
import { useStartImport } from "./queries";

const CONNECT_FORM_ID = "import-connect-form";
const SUBDOMAIN_FIELD_ID = "import-subdomain";
const API_KEY_FIELD_ID = "import-api-key";
/** In the order the fields appear on screen. */
const CONNECT_FIELD_IDS = { subdomain: SUBDOMAIN_FIELD_ID, apiKey: API_KEY_FIELD_ID };

interface ConnectImportModalProps {
  source: SourceConfig | null;
  onClose: () => void;
}

/** Asks for the source's API key (and subdomain, when it needs one), then starts the import. */
export function ConnectImportModal({ source, onClose }: ConnectImportModalProps) {
  const { t } = useTranslation("cloud");
  const { showToast } = useToast();
  const startImport = useStartImport();

  function close() {
    startImport.reset();
    onClose();
  }

  function start(credentials: ImportCredentials) {
    if (!source) {
      return;
    }
    const name = source.name;
    startImport.mutate(
      { source: source.id, credentials },
      {
        onSuccess: () => {
          showToast(t("import.modal.started", { name }));
          close();
        },
      },
    );
  }

  const footer = (
    <>
      <Button onClick={close}>{t("common:actions.cancel")}</Button>
      <Button variant="primary" type="submit" form={CONNECT_FORM_ID} loading={startImport.isPending}>
        {t("import.modal.start")}
      </Button>
    </>
  );

  return (
    <Modal
      open={source !== null}
      onClose={close}
      title={t("import.modal.title", { name: source?.name ?? "" })}
      description={t("import.modal.description")}
      footer={footer}
    >
      {source ? <ConnectForm source={source} onSubmit={start} errorMessage={startImport.error?.message ?? null} /> : null}
    </Modal>
  );
}

interface ConnectErrors {
  subdomain?: string;
  apiKey?: string;
}

interface ConnectFormProps {
  source: SourceConfig;
  onSubmit: (credentials: ImportCredentials) => void;
  errorMessage: string | null;
}

function ConnectForm({ source, onSubmit, errorMessage }: ConnectFormProps) {
  const { t } = useTranslation("cloud");
  const [subdomain, setSubdomain] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [errors, setErrors] = useState<ConnectErrors>({});

  function findErrors(): ConnectErrors {
    const found: ConnectErrors = {};
    if (source.needsSubdomain && subdomain.trim() === "") {
      found.subdomain = t("import.modal.errors.subdomain", { name: source.name });
    }
    if (apiKey.trim() === "") {
      found.apiKey = t("import.modal.errors.apiKey", { name: source.name });
    }
    return found;
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    const found = findErrors();
    setErrors(found);
    if (hasErrors(found)) {
      focusFirstError(CONNECT_FIELD_IDS, found);
      return;
    }
    onSubmit({ subdomainOrUrl: source.needsSubdomain ? subdomain.trim() : undefined, apiKey: apiKey.trim() });
  }

  return (
    <form id={CONNECT_FORM_ID} noValidate onSubmit={submit} className="flex flex-col gap-4">
      {source.needsSubdomain ? (
        <TextInput
          id={SUBDOMAIN_FIELD_ID}
          label={t("import.modal.subdomain")}
          hint={t("import.modal.subdomainHint", { domain: source.domain })}
          placeholder={t("import.modal.subdomainPlaceholder")}
          value={subdomain}
          error={errors.subdomain}
          required
          autoComplete="off"
          onChange={(event) => setSubdomain(event.target.value)}
        />
      ) : null}
      <TextInput
        id={API_KEY_FIELD_ID}
        type="password"
        label={t("import.modal.apiKey", { name: source.name })}
        value={apiKey}
        error={errors.apiKey}
        required
        autoComplete="off"
        onChange={(event) => setApiKey(event.target.value)}
      />
      {errorMessage ? <InlineMessage tone="error">{errorMessage}</InlineMessage> : null}
    </form>
  );
}
