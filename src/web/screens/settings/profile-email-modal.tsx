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
const PASSWORD_FIELD_ID = "email-change-password";

/** The server's answers about the address itself (not an email, already yours, a teammate's) go under the field. */
function isAboutTheAddress(error: unknown): boolean {
  return error instanceof ApiError && (error.status === 400 || error.status === 409);
}

/** The server says 403 when the current password is wrong. */
function isWrongCurrentPassword(error: unknown): boolean {
  return error instanceof ApiError && error.status === 403;
}

/** Asks for the new address and the current password, and sends the confirmation link to the new address. */
export function EmailChangeModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useTranslation("profile");
  const { showToast } = useToast();
  const requestChange = useRequestEmailChange();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [emailError, setEmailError] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);

  function close() {
    setEmail("");
    setPassword("");
    setEmailError(null);
    setPasswordError(null);
    requestChange.reset();
    onClose();
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    const trimmed = email.trim();
    if (!isValidEmail(trimmed)) {
      setEmailError(t("email.invalid"));
      focusField(EMAIL_FIELD_ID);
      return;
    }
    if (password === "") {
      setPasswordError(t("password.currentRequired"));
      focusField(PASSWORD_FIELD_ID);
      return;
    }
    requestChange.mutate(
      { newEmail: trimmed, currentPassword: password },
      {
        onSuccess: () => {
          showToast(t("email.sent", { email: trimmed }));
          close();
        },
        onError: (error) => {
          if (isAboutTheAddress(error)) {
            setEmailError(errorMessage(error, t("email.invalid")));
            focusField(EMAIL_FIELD_ID);
          }
          if (isWrongCurrentPassword(error)) {
            setPasswordError(errorMessage(error, t("password.currentRequired")));
            focusField(PASSWORD_FIELD_ID);
          }
        },
      },
    );
  }

  const hasUnsavedInput = email.trim() !== "" || password !== "";
  const errorHasAField = isAboutTheAddress(requestChange.error) || isWrongCurrentPassword(requestChange.error);
  let formError: string | null = null;
  if (requestChange.isError && !errorHasAField) {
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
          error={emailError}
          onChange={(event) => {
            setEmail(event.target.value);
            setEmailError(null);
          }}
        />
        <TextInput
          id={PASSWORD_FIELD_ID}
          type="password"
          label={t("password.current")}
          autoComplete="current-password"
          required
          value={password}
          error={passwordError}
          onChange={(event) => {
            setPassword(event.target.value);
            setPasswordError(null);
          }}
        />
        {formError ? <InlineMessage tone="error">{formError}</InlineMessage> : null}
      </form>
    </Modal>
  );
}
