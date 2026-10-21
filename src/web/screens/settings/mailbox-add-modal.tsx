import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import type { Mailbox } from "../../../shared/types";
import { useCreateMailbox } from "../../api/queries";
import { Button } from "../../components/button";
import { TextInput } from "../../components/fields";
import { CopyField } from "../../components/layout";
import { Modal } from "../../components/modal";
import { InlineMessage } from "../../components/states";
import { errorMessage, focusFirstError, hasErrors, isValidEmail } from "../../lib/validation";

type MailboxField = "name" | "supportAddress";
type MailboxErrors = Partial<Record<MailboxField, string>>;

const FIELD_IDS: Record<MailboxField, string> = {
  name: "mailbox-name",
  supportAddress: "mailbox-support-address",
};
const FIELDS = Object.keys(FIELD_IDS) as MailboxField[];
const FORM_ID = "add-mailbox-form";

/** Step one asks for the details. Step two shows the new mailbox's forwarding address to copy. */
export function AddMailboxModal({ onClose }: { onClose: () => void }) {
  const [createdMailbox, setCreatedMailbox] = useState<Mailbox | null>(null);

  if (createdMailbox) {
    return <MailboxCreatedModal mailbox={createdMailbox} onClose={onClose} />;
  }
  return <MailboxDetailsModal onCreated={setCreatedMailbox} onClose={onClose} />;
}

function MailboxDetailsModal({ onCreated, onClose }: { onCreated: (mailbox: Mailbox) => void; onClose: () => void }) {
  const { t } = useTranslation("settings");
  const createMailbox = useCreateMailbox();
  const [values, setValues] = useState({ name: "", supportAddress: "" });
  const [errors, setErrors] = useState<MailboxErrors>({});

  function findError(field: MailboxField, value: string): string | undefined {
    if (field === "name" && value.trim() === "") {
      return t("mailboxes.modal.nameRequired");
    }
    if (field === "supportAddress" && value.trim() === "") {
      return t("mailboxes.modal.supportAddressRequired");
    }
    if (field === "supportAddress" && !isValidEmail(value)) {
      return t("mailboxes.modal.supportAddressInvalid");
    }
    return undefined;
  }

  function changeValue(field: MailboxField, value: string) {
    setValues({ ...values, [field]: value });
    setErrors({ ...errors, [field]: undefined });
  }

  function checkField(field: MailboxField) {
    setErrors({ ...errors, [field]: findError(field, values[field]) });
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    const nextErrors: MailboxErrors = {};
    for (const field of FIELDS) {
      nextErrors[field] = findError(field, values[field]);
    }
    setErrors(nextErrors);
    if (hasErrors(nextErrors)) {
      focusFirstError(FIELD_IDS, nextErrors);
      return;
    }
    createMailbox.mutate({ name: values.name.trim(), supportAddress: values.supportAddress.trim() }, { onSuccess: onCreated });
  }

  const submitError = createMailbox.isError ? errorMessage(createMailbox.error, t("common:states.saveFailed")) : null;

  return (
    <Modal
      open
      onClose={onClose}
      title={t("mailboxes.modal.title")}
      description={t("mailboxes.modal.description")}
      footer={
        <>
          <Button onClick={onClose}>{t("common:actions.cancel")}</Button>
          <Button type="submit" form={FORM_ID} variant="primary" loading={createMailbox.isPending}>
            {t("mailboxes.modal.submit")}
          </Button>
        </>
      }
    >
      <form id={FORM_ID} noValidate onSubmit={submit} className="flex flex-col gap-4">
        <TextInput
          id={FIELD_IDS.name}
          label={t("mailboxes.modal.name")}
          placeholder={t("mailboxes.modal.namePlaceholder")}
          required
          value={values.name}
          error={errors.name}
          onChange={(event) => changeValue("name", event.target.value)}
          onBlur={() => checkField("name")}
        />
        <TextInput
          id={FIELD_IDS.supportAddress}
          type="email"
          label={t("mailboxes.modal.supportAddress")}
          placeholder={t("mailboxes.modal.supportAddressPlaceholder")}
          required
          value={values.supportAddress}
          error={errors.supportAddress}
          onChange={(event) => changeValue("supportAddress", event.target.value)}
          onBlur={() => checkField("supportAddress")}
        />
        {submitError ? <InlineMessage tone="error">{submitError}</InlineMessage> : null}
      </form>
    </Modal>
  );
}

function MailboxCreatedModal({ mailbox, onClose }: { mailbox: Mailbox; onClose: () => void }) {
  const { t } = useTranslation("settings");
  return (
    <Modal
      open
      onClose={onClose}
      title={t("mailboxes.modal.doneTitle")}
      description={t("mailboxes.modal.doneBody", { address: mailbox.supportAddress })}
      footer={
        <Button variant="primary" onClick={onClose}>
          {t("mailboxes.modal.done")}
        </Button>
      }
    >
      <CopyField label={t("mailboxes.forwardingAddress")} value={mailbox.forwardingAddress} />
    </Modal>
  );
}
