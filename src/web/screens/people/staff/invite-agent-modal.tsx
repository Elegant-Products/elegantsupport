import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import type { AgentRole } from "../../../shared/types";
import { ApiError } from "../../api/client";
import { useInviteAgent } from "../../api/queries";
import { Button } from "../../components/button";
import { TextInput } from "../../components/fields";
import { Select } from "../../components/select";
import { Modal } from "../../components/modal";
import { InlineMessage } from "../../components/states";
import { useToast } from "../../components/toast";
import { errorMessage, focusField, isValidEmail } from "../../lib/validation";

const EMAIL_FIELD_ID = "invite-email";
const ROLE_FIELD_ID = "invite-role";
const FORM_ID = "invite-teammate-form";
const ALREADY_ON_TEAM = 409;

export function InviteTeammateModal({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation("settings");
  const { showToast } = useToast();
  const inviteAgent = useInviteAgent();
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<AgentRole>("agent");
  const [emailError, setEmailError] = useState<string | undefined>(undefined);

  function findEmailError(value: string): string | undefined {
    if (value.trim() === "") {
      return t("team.modal.emailRequired");
    }
    if (!isValidEmail(value)) {
      return t("team.modal.emailInvalid");
    }
    return undefined;
  }

  function changeEmail(value: string) {
    setEmail(value);
    setEmailError(undefined);
    inviteAgent.reset();
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    const error = findEmailError(email);
    setEmailError(error);
    if (error) {
      focusField(EMAIL_FIELD_ID);
      return;
    }
    const trimmedEmail = email.trim();
    inviteAgent.mutate(
      { email: trimmedEmail, role },
      {
        onSuccess: () => {
          showToast(t("team.modal.sent", { email: trimmedEmail }));
          onClose();
        },
      },
    );
  }

  // "Already on your team" belongs to the email field. Any other failure goes under the form.
  const apiError = inviteAgent.isError ? errorMessage(inviteAgent.error, t("common:states.saveFailed")) : null;
  const isDuplicate = inviteAgent.error instanceof ApiError && inviteAgent.error.status === ALREADY_ON_TEAM;
  const emailFieldError = emailError ?? (isDuplicate ? apiError : null);
  const formError = isDuplicate ? null : apiError;

  return (
    <Modal
      open
      onClose={onClose}
      title={t("team.modal.title")}
      description={t("team.modal.description")}
      footer={
        <>
          <Button onClick={onClose}>{t("common:actions.cancel")}</Button>
          <Button type="submit" form={FORM_ID} variant="primary" loading={inviteAgent.isPending}>
            {t("team.modal.submit")}
          </Button>
        </>
      }
    >
      <form id={FORM_ID} noValidate onSubmit={submit} className="flex flex-col gap-4">
        <TextInput
          id={EMAIL_FIELD_ID}
          type="email"
          label={t("team.modal.email")}
          placeholder={t("team.modal.emailPlaceholder")}
          required
          value={email}
          error={emailFieldError}
          onChange={(event) => changeEmail(event.target.value)}
          onBlur={() => setEmailError(findEmailError(email))}
        />
        <Select
          id={ROLE_FIELD_ID}
          label={t("team.modal.role")}
          options={[
            { value: "admin", label: t("team.roles.admin") },
            { value: "agent", label: t("team.roles.agent") },
          ]}
          value={role}
          onChange={(value) => setRole(value as AgentRole)}
        />
        {formError ? <InlineMessage tone="error">{formError}</InlineMessage> : null}
      </form>
    </Modal>
  );
}
