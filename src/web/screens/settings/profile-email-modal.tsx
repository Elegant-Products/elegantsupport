import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { useRequestEmailChange } from "../../api/queries";
import { TextInput } from "../../components/fields";
import { FormModalFooter, Modal } from "../../components/modal";
import { InlineMessage } from "../../components/states";
import { useToast } from "../../components/toast";
import { ApiError } from "../../api";
import { errorMessage, focusField, isValidEmail } from "../../lib/validation";

const FORM_ID = "email-change-form";
const EMAIL_FIELD_ID = "email-change-new";

/** The server's answers about the address itself (not an email, already yours, a teammate's) go under the field. */
function isAboutTheAddress(error: unknown): boolean {
  return error instanceof ApiError && (error.status === 400 || error.status === 409);
}

/** Asks for the new address and sends the confirmation link to it. */
export function EmailChangeModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useTranslation("profile");
  const { showToast } = useToast();
  const requestChange = useRequestEmailChange();
  const [email, setEmail] = useState("");
  const [fieldError, setFieldError] = useState<string | null>(null);

  function close() {
    setEmail("");
    setFieldError(null);
    requestChange.reset();
    onClose();
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    const trimmed = email.trim();
    if (!isValidEmail(trimmed)) {
      setFieldError(t("email.invalid"));
      focusField(EMAIL_FIELD_ID);
      return;
    }
    requestChange.mutate(trimmed, {
      onSuccess: () => {
        showToast(t("email.sent", { email: trimmed }));
        close();
      },
      onError: (error) => {
        if (isAboutTheAddress(error)) {
          setFieldError(errorMessage(error, t("email.invalid")));
          focusField(EMAIL_FIELD_ID);
        }
      },
    });
  }

  const hasUnsavedInput = email.trim() !== "";
  let formError: string | null = null;
  if (requestChange.isError && !isAboutTheAddress(requestChange.error)) {
    formError = errorMessage(requestChange.error, t("common:states.saveFailed"));
  }

  return (
    <Modal
      open={open}
      onClose={close}
      hasUnsavedInput={hasUnsavedInput}
      title={t("email.modalTitle")}
      description={t("email.modalDescription")}
      footer={<FormModalFooter formId={FORM_ID} submitLabel={t("email.send")} loading={requestChange.isPending} onCancel={close} />}
    >
      <form id={FORM_ID} noValidate onSubmit={submit} className="flex flex-col gap-3">
        <TextInput
          id={EMAIL_FIELD_ID}
          type="email"
          label={t("email.newLabel")}
          placeholder={t("email.newPlaceholder")}
          autoComplete="email"
          required
          value={email}
          error={fieldError}
          onChange={(event) => {
            setEmail(event.target.value);
            setFieldError(null);
          }}
        />
        {formError ? <InlineMessage tone="error">{formError}</InlineMessage> : null}
      </form>
    </Modal>
  );
}
