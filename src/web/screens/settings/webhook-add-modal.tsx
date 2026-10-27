import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import type { WebhookEndpoint, WebhookEvent } from "../../../shared/types";
import { isValidWebhookUrl } from "../../../shared/webhooks";
import { useCreateWebhookEndpoint, useUpdateWebhookEndpoint } from "../../api/queries";
import { TextInput } from "../../components/fields";
import { FormModalFooter, Modal } from "../../components/modal";
import { MultiSelect } from "../../components/select";
import { InlineMessage } from "../../components/states";
import { useToast } from "../../components/toast";
import { errorMessage, focusFirstError, hasErrors } from "../../lib/validation";
import { eventOptions } from "./webhook-labels";
import { WebhookSecretModal } from "./webhook-secret-modal";

const FORM_ID = "webhook-endpoint-form";

/** In the order the fields appear on screen. */
const FIELD_IDS = { url: "webhook-url", events: "webhook-events" };

interface EndpointErrors {
  url?: string;
  events?: string;
}

function findErrors(url: string, events: WebhookEvent[], t: TFunction): EndpointErrors {
  const errors: EndpointErrors = {};
  if (!isValidWebhookUrl(url)) {
    errors.url = t("webhooks:addModal.urlError");
  }
  if (events.length === 0) {
    errors.events = t("webhooks:addModal.eventsError");
  }
  return errors;
}

/** Step one takes the URL and events. Step two shows the signing secret, once. */
export function AddWebhookModal({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation("webhooks");
  const createEndpoint = useCreateWebhookEndpoint();
  const [secret, setSecret] = useState<string | null>(null);

  if (secret) {
    return <WebhookSecretModal title={t("secretModal.createdTitle")} secret={secret} onClose={onClose} />;
  }
  return (
    <EndpointFormModal
      initialUrl=""
      initialEvents={[]}
      title={t("addModal.title")}
      description={t("addModal.description")}
      submitLabel={t("addModal.submit")}
      saving={createEndpoint.isPending}
      saveError={errorMessage(createEndpoint.error, t("common:states.saveFailed"))}
      onSave={(url, events) => createEndpoint.mutate({ url, events }, { onSuccess: (result) => setSecret(result.secret) })}
      onClose={onClose}
    />
  );
}

/** The same form, filled in with the endpoint's URL and events. The secret isn't shown and doesn't change; the delivery log stays. */
export function EditWebhookModal({ endpoint, onClose }: { endpoint: WebhookEndpoint; onClose: () => void }) {
  const { t } = useTranslation("webhooks");
  const { showToast } = useToast();
  const updateEndpoint = useUpdateWebhookEndpoint();

  function save(url: string, events: WebhookEvent[]) {
    updateEndpoint.mutate(
      { endpointId: endpoint.id, url, events },
      {
        onSuccess: () => {
          showToast(t("addModal.saved"));
          onClose();
        },
      },
    );
  }

  return (
    <EndpointFormModal
      initialUrl={endpoint.url}
      initialEvents={endpoint.events}
      title={t("addModal.editTitle")}
      description={t("addModal.editDescription")}
      submitLabel={t("addModal.editSubmit")}
      saving={updateEndpoint.isPending}
      saveError={errorMessage(updateEndpoint.error, t("common:states.saveFailed"))}
      onSave={save}
      onClose={onClose}
    />
  );
}

interface EndpointFormModalProps {
  initialUrl: string;
  initialEvents: WebhookEvent[];
  title: string;
  description: string;
  submitLabel: string;
  saving: boolean;
  saveError: string | null;
  /** Called with the trimmed URL once the fields are valid. */
  onSave: (url: string, events: WebhookEvent[]) => void;
  onClose: () => void;
}

function EndpointFormModal({ initialUrl, initialEvents, title, description, submitLabel, saving, saveError, onSave, onClose }: EndpointFormModalProps) {
  const { t } = useTranslation("webhooks");
  const [url, setUrl] = useState(initialUrl);
  const [events, setEvents] = useState<WebhookEvent[]>(initialEvents);
  const [triedToSubmit, setTriedToSubmit] = useState(false);
  const [urlChecked, setUrlChecked] = useState(false);

  const allErrors = findErrors(url, events, t);
  // The URL is checked when the field is left; everything is checked after the first Submit.
  const errors: EndpointErrors = {};
  if (triedToSubmit || (urlChecked && url.trim() !== "")) {
    errors.url = allErrors.url;
  }
  if (triedToSubmit) {
    errors.events = allErrors.events;
  }

  const hasUnsavedInput = url !== initialUrl || events.join(",") !== initialEvents.join(",");

  function submit(event: FormEvent) {
    event.preventDefault();
    setTriedToSubmit(true);
    if (hasErrors(allErrors)) {
      focusFirstError(FIELD_IDS, allErrors);
      return;
    }
    onSave(url.trim(), events);
  }

  return (
    <Modal
      open
      onClose={onClose}
      hasUnsavedInput={hasUnsavedInput}
      title={title}
      description={description}
      footer={<FormModalFooter formId={FORM_ID} submitLabel={submitLabel} loading={saving} onCancel={onClose} />}
    >
      <form id={FORM_ID} noValidate onSubmit={submit} className="flex flex-col gap-4">
        <TextInput
          id={FIELD_IDS.url}
          type="url"
          label={t("addModal.url")}
          placeholder={t("addModal.urlPlaceholder")}
          required
          value={url}
          error={errors.url}
          autoComplete="off"
          onChange={(event) => {
            setUrl(event.target.value);
            setUrlChecked(false);
          }}
          onBlur={() => setUrlChecked(true)}
        />
        <MultiSelect<WebhookEvent>
          id={FIELD_IDS.events}
          label={t("addModal.events")}
          placeholder={t("addModal.eventsPlaceholder")}
          required
          options={eventOptions(t)}
          values={events}
          error={errors.events}
          onChange={setEvents}
        />
        {saveError ? <InlineMessage tone="error">{saveError}</InlineMessage> : null}
      </form>
    </Modal>
  );
}
