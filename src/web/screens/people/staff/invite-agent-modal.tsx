import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import type { AgentRole } from "../../../../shared/types";
import { ApiError } from "../../../api/client";
import { useInviteAgent } from "../../../api/queries";
import { Button } from "../../../components/button";
import { TextInput } from "../../../components/fields";
import { Select } from "../../../components/select";
import { Modal } from "../../../components/modal";
import { InlineMessage } from "../../../components/states";
import { useToast } from "../../../components/toast";
import { errorMessage, focusField, isValidEmail } from "../../../lib/validation";
import { assignableRoleOptions } from "./roles";

const EMAIL_FIELD_ID = "invite-email";
const ROLE_FIELD_ID = "invite-role";
const FORM_ID = "invite-agent-form";
const ALREADY_ON_TEAM = 409;

export function InviteAgentModal({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation("people");
  const { showToast } = useToast();
  const inviteAgent = useInviteAgent();
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<AgentRole>("agent");
  const [emailError, setEmailError] = useState<string | undefined>(undefined);

  function findEmailError(value: string): string | undefined {
    if (value.trim() === "") {
      return t("agents.invite.emailRequired");
    }
    if (!isValidEmail(value)) {
      return t("agents.invite.emailInvalid");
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
          showToast(t("agents.invite.sent", { email: trimmedEmail }));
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
      title={t("agents.invite.title")}
      description={t("agents.invite.description")}
      footer={
        <>
          <Button onClick={onClose}>{t("common:actions.cancel")}</Button>
          <Button type="submit" form={FORM_ID} variant="primary" loading={inviteAgent.isPending}>
            {t("agents.invite.submit")}
          </Button>
        </>
      }
    >
      <form id={FORM_ID} noValidate onSubmit={submit} className="flex flex-col gap-4">
        <TextInput
          id={EMAIL_FIELD_ID}
          type="email"
          label={t("agents.invite.email")}
          placeholder={t("agents.invite.emailPlaceholder")}
          required
          value={email}
          error={emailFieldError}
          onChange={(event) => changeEmail(event.target.value)}
          onBlur={() => setEmailError(findEmailError(email))}
        />
        <Select
          id={ROLE_FIELD_ID}
          label={t("agents.invite.role")}
          options={assignableRoleOptions(t)}
          value={role}
          onChange={(value) => setRole(value as AgentRole)}
        />
        {formError ? <InlineMessage tone="error">{formError}</InlineMessage> : null}
      </form>
    </Modal>
  );
}
