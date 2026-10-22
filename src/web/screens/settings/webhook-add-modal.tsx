import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import type { WebhookEvent } from "../../../shared/types";
import { isValidWebhookUrl } from "../../../shared/webhooks";
import { useCreateWebhookEndpoint } from "../../api/queries";
import { TextInput } from "../../components/fields";
import { FormModalFooter, Modal } from "../../components/modal";
import { MultiSelect } from "../../components/select";
import { InlineMessage } from "../../components/states";
import { errorMessage, focusFirstError, hasErrors } from "../../lib/validation";
import { eventOptions } from "./webhook-labels";
import { WebhookSecretModal } from "./webhook-secret-modal";

const FORM_ID = "add-webhook-form";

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
  const [secret, setSecret] = useState<string | null>(null);

  if (secret) {
    return <WebhookSecretModal title={t("secretModal.createdTitle")} secret={secret} onClose={onClose} />;
  }
  return <EndpointFormModal onCreated={setSecret} onClose={onClose} />;
}

function EndpointFormModal({ onCreated, onClose }: { onCreated: (secret: string) => void; onClose: () => void }) {
  const { t } = useTranslation("webhooks");
  const createEndpoint = useCreateWebhookEndpoint();
  const [url, setUrl] = useState("");
  const [events, setEvents] = useState<WebhookEvent[]>([]);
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

  function submit(event: FormEvent) {
    event.preventDefault();
    setTriedToSubmit(true);
    if (hasErrors(allErrors)) {
      focusFirstError(FIELD_IDS, allErrors);
      return;
    }
    createEndpoint.mutate({ url: url.trim(), events }, { onSuccess: (result) => onCreated(result.secret) });
  }

  const submitError = errorMessage(createEndpoint.error, t("common:states.saveFailed"));

  return (
    <Modal
      open
      onClose={onClose}
      title={t("addModal.title")}
      description={t("addModal.description")}
      footer={<FormModalFooter formId={FORM_ID} submitLabel={t("addModal.submit")} loading={createEndpoint.isPending} onCancel={onClose} />}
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
        {submitError ? <InlineMessage tone="error">{submitError}</InlineMessage> : null}
      </form>
    </Modal>
  );
}
